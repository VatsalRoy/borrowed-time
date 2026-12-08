"""Conformalized quantile regression (CQR): global and Mondrian (bucketed).

Score on calibration windows: s = max(q10 - y, y - q90)
  (negative when y is inside the interval, positive when outside).
Correction q_hat = the ceil((n+1)(1-alpha))-th smallest score.
Interval = [q10 - q_hat, q90 + q_hat].

Mondrian: a separate q_hat per bucket of PREDICTED median RUL (known at
inference time), so easy early-life windows can't hide end-of-life errors.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

DEFAULT_EDGES = (30.0, 60.0, 90.0)     # buckets: <=30, 30-60, 60-90, >90


def conformal_quantile(scores: np.ndarray, alpha: float) -> float:
    s = np.sort(np.asarray(scores, float))
    n = len(s)
    k = int(np.ceil((n + 1) * (1 - alpha)))
    return float(s[min(k, n) - 1]) if n else 0.0


def scores(q10, q90, y) -> np.ndarray:
    return np.maximum(np.asarray(q10) - y, np.asarray(y) - np.asarray(q90))


def bucket_of(q50, edges=DEFAULT_EDGES) -> np.ndarray:
    return np.digitize(np.asarray(q50), edges, right=True)   # 0..len(edges)


@dataclass
class Calibrator:
    alpha: float = 0.2
    edges: tuple = DEFAULT_EDGES
    mondrian: bool = True
    q_hat: list = field(default_factory=list)     # one per bucket (or one if global)
    n_per_bucket: list = field(default_factory=list)

    def fit(self, q10, q50, q90, y) -> "Calibrator":
        s = scores(q10, q90, y)
        if not self.mondrian:
            self.q_hat, self.n_per_bucket = [conformal_quantile(s, self.alpha)], [len(s)]
            return self
        b = bucket_of(q50, self.edges)
        glob = conformal_quantile(s, self.alpha)
        self.q_hat, self.n_per_bucket = [], []
        for i in range(len(self.edges) + 1):
            m = b == i
            # a bucket with too few windows falls back to the global correction
            self.q_hat.append(conformal_quantile(s[m], self.alpha) if m.sum() >= 30 else glob)
            self.n_per_bucket.append(int(m.sum()))
        return self

    def interval(self, q10, q50, q90):
        qh = np.asarray(self.q_hat)
        corr = qh[bucket_of(q50, self.edges)] if self.mondrian else qh[0]
        return np.clip(np.asarray(q10) - corr, 0, None), np.asarray(q90) + corr

    def to_dict(self) -> dict:
        return {"alpha": self.alpha, "edges": list(self.edges), "mondrian": self.mondrian,
                "q_hat": self.q_hat, "n_per_bucket": self.n_per_bucket}

    @classmethod
    def from_dict(cls, d: dict) -> "Calibrator":
        return cls(d["alpha"], tuple(d["edges"]), d["mondrian"], d["q_hat"], d["n_per_bucket"])


def coverage_by_true_bucket(lo, hi, y, edges=(30, 60, 90, 125)) -> dict:
    """Coverage overall and per TRUE-RUL bucket (for reporting only)."""
    y = np.asarray(y)
    inside = (y >= lo) & (y <= hi)
    out = {"all": float(inside.mean())}
    prev = 0
    for e in edges:
        m = (y > prev) & (y <= e) if prev else (y <= e)
        out[f"{prev}-{e}"] = float(inside[m].mean()) if m.any() else float("nan")
        prev = e
    return out


def save_calibration(path: Path, cal: Calibrator, extra: dict) -> None:
    Path(path).write_text(json.dumps({**cal.to_dict(), **extra}, indent=1))