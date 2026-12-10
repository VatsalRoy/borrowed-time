"""Demo mode: a live fleet of NASA TEST engines (never seen by any model) and a "fleet clock".

  python -m borrowed_time.demo --download data   # fetch the NASA files (used in the Docker build)

Fleet clock rules (same as the dollar replay):
  - an ALERT books maintenance `lead` cycles later; if that is before the engine's true
    failure cycle (known from NASA's labels) it is recorded as maintenance in time,
    otherwise as a failure;
  - when an engine's data runs out without an alert: if even an immediate alert would be
    too late (true remaining life <= lead) it is a missed failure, otherwise the stream
    just ends and its predictions are scored against the true labels;
  - a closed engine is replaced by the next unseen engine, so the fleet size is constant.
Numpy only (runs in the lean serving image).
"""
from __future__ import annotations

import argparse
import threading
import urllib.request
from pathlib import Path

import numpy as np

MIRROR = "https://raw.githubusercontent.com/hankroark/Turbofan-Engine-Degradation/master/CMAPSSData/{}"
FILES = ("test_FD004.txt", "RUL_FD004.txt")


def download(dest: str | Path) -> Path:
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    for f in FILES:
        if not (dest / f).exists():
            (dest / f).write_bytes(urllib.request.urlopen(MIRROR.format(f), timeout=60).read())
    return dest


def load_engines(data_dir: str | Path) -> dict:
    d = Path(data_dir)
    raw = np.loadtxt(d / "test_FD004.txt", usecols=range(26))
    rul_end = np.loadtxt(d / "RUL_FD004.txt").astype(int)
    engines = {}
    for i, u in enumerate(np.unique(raw[:, 0]).astype(int)):
        g = raw[raw[:, 0] == u]
        g = g[np.argsort(g[:, 1])]
        cycles = g[:, 1].astype(int)
        engines[u] = {"cycles": cycles, "settings": g[:, 2:5], "sensors": g[:, 5:26],
                      "true_failure_cycle": int(cycles[-1] + rul_end[i])}
    return engines


class DemoFleet:
    def __init__(self, service, data_dir: str | Path, size: int = 40, seed: int = 0):
        self.svc, self.size = service, size
        self.engines = load_engines(data_dir)
        self.rng = np.random.default_rng(seed)
        self.queue = list(self.rng.permutation(list(self.engines)))
        self.active: dict[str, dict] = {}
        self.uses: dict[int, int] = {}
        self.stats = {"maintained_in_time": 0, "failed_after_alert": 0, "missed_failures": 0,
                      "stream_ended": 0, "clock": 0}
        self.lock = threading.Lock()

    def _reading(self, e: dict, i: int) -> dict:
        return {"cycle": int(e["cycles"][i]), "settings": e["settings"][i].tolist(),
                "sensors": e["sensors"][i].tolist()}

    def _add(self, fresh: bool) -> None:
        u = int(self.queue.pop(0)); self.queue.append(u)
        self.uses[u] = self.uses.get(u, 0) + 1
        aid = f"ENG-{u:03d}" + (f"-r{self.uses[u]}" if self.uses[u] > 1 else "")
        e = self.engines[u]
        n = len(e["cycles"])
        # seeded engines start part-way through their data; replacements start fresh
        start = min(n, 30) if fresh else int(self.rng.uniform(0.3, 0.85) * n)
        start = max(start, min(n, 30))
        self.svc.ingest(aid, [self._reading(e, i) for i in range(start)])
        self.active[aid] = {"unit": u, "pos": start}
        self._settle(aid)

    def _fill(self, fresh: bool) -> None:
        # bounded: if every candidate closes at once (e.g. a model that alerts on everything)
        # we stop instead of looping forever
        for _ in range(2 * len(self.engines)):
            if len(self.active) >= self.size:
                return
            self._add(fresh)

    def seed(self) -> dict:
        with self.lock:
            self._fill(fresh=False)
            return self.state()

    def _settle(self, aid: str) -> bool:
        """Close the asset if the fleet-clock rules say so. Returns True if closed."""
        st = self.active[aid]
        e = self.engines[st["unit"]]
        a = self.svc.assets[aid]
        last, F = a.cycles[-1], e["true_failure_cycle"]
        ended = st["pos"] >= len(e["cycles"])
        lead = self.svc.config["lead"]
        if a.status == "ALERT":
            tm = a.alert_cycle + lead
            if tm < F and (last >= tm or ended):
                self.svc.record_outcome(aid, "maintenance", max(tm, last)); self.stats["maintained_in_time"] += 1
            elif tm >= F and ended:
                self.svc.record_outcome(aid, "failure", F); self.stats["failed_after_alert"] += 1
            else:
                return False
        elif ended:
            if F - last <= lead:
                self.svc.record_outcome(aid, "failure", F); self.stats["missed_failures"] += 1
            else:
                self.svc.record_outcome(aid, "end_of_data", F); self.stats["stream_ended"] += 1
        else:
            return False
        del self.active[aid]
        return True

    def advance(self, cycles: int = 10) -> dict:
        with self.lock:
            for _ in range(cycles):
                for aid in list(self.active):
                    st = self.active[aid]
                    e = self.engines[st["unit"]]
                    if st["pos"] < len(e["cycles"]):
                        self.svc.ingest(aid, [self._reading(e, st["pos"])])
                        st["pos"] += 1
                    self._settle(aid)
                self._fill(fresh=True)
                self.stats["clock"] += 1
            return self.state()

    def state(self) -> dict:
        return {"fleet_size": len(self.active), "stats": dict(self.stats),
                "note": "NASA C-MAPSS FD004 test engines, never seen by any model; "
                        "true failure cycles come from NASA's labels."}

    def truth(self, aid: str) -> dict | None:
        """Demo-only ground truth for the 'show ground truth' toggle."""
        st = self.active.get(aid)
        if st is None:
            return None
        F = self.engines[st["unit"]]["true_failure_cycle"]
        return {"true_failure_cycle": F, "true_rul_now": F - self.svc.assets[aid].cycles[-1]}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--download", default="data")
    print("downloaded to", download(ap.parse_args().download))