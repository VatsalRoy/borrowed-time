"""Onboarding drift check with the Population Stability Index (PSI).

Why "onboarding": training data covers whole lives (healthy -> failing), so a young
fleet compared with it looks like drift when it is just younger. Instead we compare
each asset's FIRST 30 cycles (healthy by construction) with the training engines'
first 30 cycles. That catches a new site, a sensor swap or a calibration offset.

PSI = sum over bins of (cur - ref) * ln(cur / ref).
Rule of thumb: < 0.1 stable, 0.1-0.25 investigate, > 0.25 act.

The rule of thumb assumes independent rows. Ours come in correlated blocks of 30
per engine and engines differ a lot, so a healthy 20-engine fleet can score 0.25
by chance. We therefore MEASURE the chance level: draw many random fleets of
healthy training engines and take each sensor's 95th / 99th percentile PSI as its
investigate / action threshold (never below the rule of thumb).
"""
from __future__ import annotations

import numpy as np

STABLE, ACTION = 0.10, 0.25
ONBOARD_CYCLES = 30
MIN_ROWS, MIN_ASSETS = 150, 10
EPS = 1e-4


def reference_bins(ref: np.ndarray, n_bins: int = 10) -> list[dict]:
    """Per feature: inner bin edges from reference deciles + EMPIRICAL reference fractions.

    Empirical fractions matter: quantised sensors have tied deciles, so assuming
    10% per bin would report large PSI on perfectly healthy data.
    """
    out = []
    for j in range(ref.shape[1]):
        edges = np.unique(np.quantile(ref[:, j], np.linspace(0, 1, n_bins + 1)[1:-1]))
        frac = _fractions(ref[:, j], edges)
        out.append({"edges": edges.tolist(), "frac": frac.tolist()})
    return out


def _fractions(x: np.ndarray, edges) -> np.ndarray:
    idx = np.searchsorted(np.asarray(edges), x, side="right")
    counts = np.bincount(idx, minlength=len(edges) + 1).astype(float)
    return np.clip(counts / max(len(x), 1), EPS, None)


def psi(ref_frac, cur_frac) -> float:
    r, c = np.asarray(ref_frac), np.asarray(cur_frac)
    return float(np.sum((c - r) * np.log(c / r)))


def level(v: float) -> str:
    return "stable" if v < STABLE else ("investigate" if v < ACTION else "action")


NULL_FLEET = 20      # fleet size the chance thresholds are measured at


def null_thresholds(ref: np.ndarray, groups: np.ndarray, bins: list[dict], n_assets: int = NULL_FLEET,
                    n_sims: int = 300, seed: int = 0) -> dict:
    """Per-sensor PSI that random fleets of HEALTHY training engines reach by chance."""
    rng = np.random.default_rng(seed)
    ids = np.unique(groups)
    sims = np.zeros((n_sims, ref.shape[1]))
    for s in range(n_sims):
        m = np.isin(groups, rng.choice(ids, n_assets, replace=False))
        for j, b in enumerate(bins):
            sims[s, j] = psi(b["frac"], _fractions(ref[m, j], b["edges"]))
    return {"n_assets": n_assets, "n_sims": n_sims,
            "investigate": np.maximum(np.quantile(sims, 0.95, 0), STABLE).round(4).tolist(),
            "action": np.maximum(np.quantile(sims, 0.99, 0), ACTION).round(4).tolist()}


def drift_report(bins: list[dict], features: list[str], current: np.ndarray, n_assets: int,
                 thresholds: dict | None = None) -> dict:
    """current: (rows, F) onboarding rows from the live fleet, normalised like the reference.
    Chance level shrinks roughly with 1/fleet size, so thresholds scale by NULL_FLEET / n_assets
    (never below the rule of thumb)."""
    if len(current) < MIN_ROWS or n_assets < MIN_ASSETS:
        return {"status": "insufficient_data", "rows": int(len(current)), "assets": int(n_assets),
                "needs": {"rows": MIN_ROWS, "assets": MIN_ASSETS}, "per_sensor": {}}
    F = len(features)
    scale = (thresholds["n_assets"] / n_assets) if thresholds else 1.0
    inv = np.maximum(np.array(thresholds["investigate"]) * scale, STABLE) if thresholds else np.full(F, STABLE)
    act = np.maximum(np.array(thresholds["action"]) * scale, ACTION) if thresholds else np.full(F, ACTION)
    per, ratio = {}, {}
    for j, name in enumerate(features):
        v = psi(bins[j]["frac"], _fractions(current[:, j], bins[j]["edges"]))
        lvl = "action" if v > act[j] else ("investigate" if v > inv[j] else "stable")
        per[name] = {"psi": round(v, 4), "action_threshold": round(float(act[j]), 4), "level": lvl}
        ratio[name] = v / act[j]
    worst = max(ratio, key=ratio.get)
    return {"status": per[worst]["level"], "worst_sensor": worst, "worst_psi": per[worst]["psi"],
            "rows": int(len(current)), "assets": int(n_assets), "per_sensor": per}