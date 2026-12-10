"""FleetService: the product logic behind the API. numpy + onnxruntime only (no torch, no pandas).

For each reading: normalise (per model) -> window -> 5 ONNX models -> average
-> Mondrian interval -> debounced, latched alert status.
"""
from __future__ import annotations

import json
import threading
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .conformal import Calibrator
from .drift import ONBOARD_CYCLES, drift_report

N_SETTINGS, N_SENSORS = 3, 21
SENSOR_NAMES = [f"s{i}" for i in range(1, N_SENSORS + 1)]


class ServiceError(Exception):
    """Base class; the API maps subclasses to HTTP status codes."""


class OutOfOrderError(ServiceError):
    pass


class AssetClosedError(ServiceError):
    pass


class UnknownAssetError(ServiceError):
    pass


class InvalidReadingError(ServiceError):
    pass


# ------------------------------------------------------------------ preprocessing
class NumpyPreprocessor:
    """Same maths as data.Preprocessor.transform_array, loaded from its JSON."""

    def __init__(self, d: dict):
        self.set_mean, self.set_std = np.array(d["set_mean"]), np.array(d["set_std"])
        self.centroids, self.mean, self.std = (np.array(d[k]) for k in ("centroids", "mean", "std"))
        self.features = d["features"]
        self.idx = [SENSOR_NAMES.index(n) for n in self.features]

    def transform(self, settings: np.ndarray, sensors: np.ndarray) -> np.ndarray:
        z = (settings - self.set_mean) / self.set_std
        cond = ((z[:, None, :] - self.centroids[None]) ** 2).sum(-1).argmin(1)
        x = (sensors - self.mean[cond]) / self.std[cond]
        return x[:, self.idx].astype(np.float32)


def windows_at(x: np.ndarray, ends: np.ndarray, w: int) -> np.ndarray:
    """Windows of length w ending at row indices `ends`; rows before 0 repeat row 0
    (identical to data.window_array's left padding)."""
    idx = np.clip(ends[:, None] - (w - 1) + np.arange(w)[None, :], 0, None)
    return x[idx]


# ------------------------------------------------------------------ state
@dataclass
class Asset:
    asset_id: str
    cycles: list = field(default_factory=list)
    settings: list = field(default_factory=list)
    sensors: list = field(default_factory=list)
    feats: list = field(default_factory=list)          # one growing array per model
    preds: list = field(default_factory=list)          # one dict per reading
    run: int = 0                                        # consecutive flagged readings
    status: str = "OK"
    alert_cycle: int | None = None
    closed: bool = False
    outcome: dict | None = None


class FleetService:
    def __init__(self, bundle_dir: str | Path):
        import onnxruntime as ort

        b = Path(bundle_dir)
        self.meta = json.loads((b / "bundle.json").read_text())
        cal = json.loads((b / "calibration.json").read_text())
        self.calibrator = Calibrator.from_dict(cal)
        self.config = {"theta": float(cal["theta"]), "k": int(cal["k"]), "lead": int(cal["cost_model"]["lead"])}
        self.cost_model = cal["cost_model"]
        self.window, self.cap = self.meta["window"], self.meta["cap"]
        self.features = self.meta["features"]
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 1
        self.models = []
        for f in self.meta["folds"]:
            pre = NumpyPreprocessor(json.loads((b / f["preprocessor"]).read_text()))
            sess = ort.InferenceSession(str(b / f["onnx"]), opts, providers=["CPUExecutionProvider"])
            self.models.append((pre, sess, np.array(f["healthy_baseline"], np.float32)))
        self.assets: dict[str, Asset] = {}
        self.scored: deque = deque(maxlen=5000)          # (abs_err, covered) per scored prediction
        self.counters = {"readings": 0, "alerts": 0, "failures": 0, "maintenance": 0,
                         "maintenance_after_alert": 0, "end_of_data": 0}
        self.lock = threading.RLock()

    # -------------------------------------------------------------- inference
    def _predict(self, windows_per_model: list[np.ndarray]) -> dict:
        qs, ls = [], []
        for (_, sess, _), X in zip(self.models, windows_per_model):
            q, logit = sess.run(None, {"x": X})
            qs.append(q); ls.append(logit)
        q = np.clip(np.mean(qs, 0) * self.cap, 0, None)
        p_fail = np.mean([1 / (1 + np.exp(-l)) for l in ls], 0)
        lo, hi = self.calibrator.interval(q[:, 0], q[:, 1], q[:, 2])
        return {"q10": q[:, 0], "q50": q[:, 1], "q90": q[:, 2], "lo": lo, "hi": hi, "p_fail": p_fail}

    @staticmethod
    def _validate(readings: list[dict]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        if not readings:
            raise InvalidReadingError("no readings")
        try:
            cyc = np.array([int(r["cycle"]) for r in readings])
            st = np.array([r["settings"] for r in readings], float)
            se = np.array([r["sensors"] for r in readings], float)
        except (KeyError, ValueError, TypeError) as e:
            raise InvalidReadingError(f"malformed reading: {e}") from e
        if st.shape != (len(readings), N_SETTINGS) or se.shape != (len(readings), N_SENSORS):
            raise InvalidReadingError(f"need {N_SETTINGS} settings and {N_SENSORS} sensors per reading")
        if not (np.isfinite(st).all() and np.isfinite(se).all()):
            raise InvalidReadingError("NaN or infinite values are rejected, not guessed")
        if (np.diff(cyc) <= 0).any():
            raise OutOfOrderError("cycles within a batch must be strictly increasing")
        return cyc, st, se

    def ingest(self, asset_id: str, readings: list[dict]) -> dict:
        cyc, st, se = self._validate(readings)
        with self.lock:
            a = self.assets.get(asset_id)
            if a is None:
                a = self.assets[asset_id] = Asset(asset_id, feats=[np.zeros((0, len(self.features)), np.float32)
                                                                   for _ in self.models])
            if a.closed:
                raise AssetClosedError(f"asset {asset_id} is closed ({a.outcome['kind']}); use a new asset id")
            if a.cycles and cyc[0] <= a.cycles[-1]:
                raise OutOfOrderError(f"cycle {int(cyc[0])} is not after last cycle {a.cycles[-1]}")

            n0 = len(a.cycles)
            a.cycles += cyc.tolist(); a.settings += st.tolist(); a.sensors += se.tolist()
            ends = np.arange(n0, len(a.cycles))
            wins = []
            for m, (pre, _, _) in enumerate(self.models):
                a.feats[m] = np.concatenate([a.feats[m], pre.transform(st, se)])
                wins.append(windows_at(a.feats[m], ends, self.window))
            p = self._predict(wins)

            theta, k = self.config["theta"], self.config["k"]
            for i, c in enumerate(cyc):
                flagged = p["lo"][i] <= theta
                a.run = a.run + 1 if flagged else 0
                if a.status != "ALERT":                      # ALERT is latched
                    if a.run >= k:
                        a.status, a.alert_cycle = "ALERT", int(c)
                        self.counters["alerts"] += 1
                    else:
                        a.status = "WATCH" if a.run > 0 else "OK"
                a.preds.append({"cycle": int(c), **{key: round(float(v[i]), 3) for key, v in p.items()},
                                "status": a.status})
            self.counters["readings"] += len(cyc)
            return self.asset(asset_id)

    # -------------------------------------------------------------- queries
    def _summary(self, a: Asset) -> dict:
        last = a.preds[-1] if a.preds else None
        out = {"asset_id": a.asset_id, "status": a.status, "closed": a.closed, "outcome": a.outcome,
               "n_readings": len(a.cycles), "last_cycle": a.cycles[-1] if a.cycles else None,
               "alert_cycle": a.alert_cycle, "prediction": last}
        if last:
            lead = self.config["lead"]
            if a.status == "ALERT":
                out["recommendation"] = (f"Book maintenance now: even the pessimistic estimate is "
                                         f"{last['lo']:.0f} cycles and a crew needs {lead}.")
            elif a.status == "WATCH":
                out["recommendation"] = "Watch: one or more recent readings crossed the alert trigger."
            else:
                out["recommendation"] = (f"No action: about {last['q50']:.0f} cycles left "
                                         f"(80% range {last['lo']:.0f}-{last['hi']:.0f}).")
        return out

    def asset(self, asset_id: str, explain: bool = False) -> dict:
        with self.lock:
            a = self._get(asset_id)
            out = self._summary(a)
            if explain and a.preds:
                out["explanation"] = self.explain(asset_id)
            return out

    def history(self, asset_id: str) -> list[dict]:
        with self.lock:
            return list(self._get(asset_id).preds)

    def fleet(self) -> dict:
        with self.lock:
            rows = [self._summary(a) for a in self.assets.values()]
        order = {"ALERT": 0, "WATCH": 1, "OK": 2}
        rows.sort(key=lambda r: (r["closed"], order[r["status"]],
                                 r["prediction"]["lo"] if r["prediction"] else 1e9))
        counts = {s: sum(1 for r in rows if r["status"] == s and not r["closed"]) for s in order}
        return {"counts": counts, "n_assets": len(rows), "counters": dict(self.counters),
                "config": dict(self.config), "assets": rows}

    def _get(self, asset_id: str) -> Asset:
        if asset_id not in self.assets:
            raise UnknownAssetError(f"unknown asset {asset_id}")
        return self.assets[asset_id]

    # -------------------------------------------------------------- explainability
    def explain(self, asset_id: str, top: int = 5) -> list[dict]:
        """Occlusion: replace one sensor by its healthy baseline over the latest window
        and see how much the median RUL rises. Big rise = sensor pulling RUL down."""
        with self.lock:
            a = self._get(asset_id)
            end = np.array([len(a.cycles) - 1])
            base_w, occl = [], []
            F = len(self.features)
            for m, (_, _, healthy) in enumerate(self.models):
                w = windows_at(a.feats[m], end, self.window)[0]
                base_w.append(w[None])
                batch = np.repeat(w[None], F, 0)
                batch[np.arange(F), :, np.arange(F)] = healthy[:, None]
                occl.append(batch)
            base = self._predict(base_w)["q50"][0]
            q = self._predict(occl)["q50"]
        effect = q - base
        order = np.argsort(-effect)[:top]
        return [{"sensor": self.features[j], "rul_gain_if_healthy": round(float(effect[j]), 2)} for j in order]

    # -------------------------------------------------------------- outcomes
    def record_outcome(self, asset_id: str, kind: str, cycle: int | None = None) -> dict:
        """failure: scores every earlier prediction (true RUL now known).
        maintenance: right-censored (we never learn when it would have failed), not scored.
        end_of_data (demo only): the data stream ends but the true failure cycle is known
        (NASA test labels), so predictions are scored without counting a failure."""
        if kind not in ("failure", "maintenance", "end_of_data"):
            raise InvalidReadingError("kind must be 'failure' or 'maintenance'")
        with self.lock:
            a = self._get(asset_id)
            if a.closed:
                raise AssetClosedError(f"asset {asset_id} already has an outcome")
            end = int(cycle if cycle is not None else a.cycles[-1])
            if a.cycles and end < a.cycles[-1]:
                raise OutOfOrderError("outcome cycle is before the last reading")
            scored = 0
            if kind in ("failure", "end_of_data"):
                self.counters["failures" if kind == "failure" else "end_of_data"] += 1
                for p in a.preds:
                    y = min(end - p["cycle"], self.cap)
                    self.scored.append((abs(p["q50"] - y), p["lo"] <= y <= p["hi"]))
                    scored += 1
            else:
                self.counters["maintenance"] += 1
                if a.status == "ALERT":
                    self.counters["maintenance_after_alert"] += 1
            a.closed, a.outcome = True, {"kind": kind, "cycle": end, "status_at_outcome": a.status}
            return {"asset_id": asset_id, "outcome": a.outcome, "predictions_scored": scored}

    def performance(self) -> dict:
        with self.lock:
            if not self.scored:
                return {"n_scored": 0, "rolling_mae_cycles": None, "interval_coverage": None}
            err, cov = zip(*self.scored)
        return {"n_scored": len(err), "rolling_mae_cycles": round(float(np.mean(err)), 2),
                "interval_coverage": round(float(np.mean(cov)), 3), "target_coverage": 0.8}

    # -------------------------------------------------------------- drift
    def drift(self) -> dict:
        """Onboarding drift: each asset's first 30 cycles vs the training fleet's first 30."""
        pre0 = self.models[0][0]
        with self.lock:
            rows, n = [], 0
            for a in self.assets.values():
                m = np.array(a.cycles) <= ONBOARD_CYCLES
                if m.any():
                    rows.append(pre0.transform(np.array(a.settings)[m], np.array(a.sensors)[m]))
                    n += 1
        cur = np.concatenate(rows) if rows else np.zeros((0, len(self.features)))
        return drift_report(self.meta["drift_reference"], self.features, cur, n,
                            self.meta.get("drift_thresholds"))

    # -------------------------------------------------------------- config
    def set_config(self, theta: float | None = None, k: int | None = None, lead: int | None = None) -> dict:
        """Applies to FUTURE readings only; history and latched alerts are not rewritten."""
        with self.lock:
            if theta is not None:
                if not 0 <= theta <= self.cap:
                    raise InvalidReadingError(f"theta must be within 0..{self.cap}")
                self.config["theta"] = float(theta)
            if k is not None:
                if not 1 <= k <= 20:
                    raise InvalidReadingError("k must be within 1..20")
                self.config["k"] = int(k)
            if lead is not None:
                if not 0 <= lead <= 200:
                    raise InvalidReadingError("lead must be within 0..200")
                self.config["lead"] = int(lead)
            return dict(self.config)