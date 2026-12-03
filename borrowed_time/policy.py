"""Cost model, maintenance policies, replay and bootstrap CIs.

Replay rule for one run-to-failure engine of life T (its last cycle):
  - the policy alerts at cycle t_a (or never);
  - maintenance happens lead cycles later: t_m = t_a + lead;
  - if t_m >= T the engine failed first -> cost C_u, ran T cycles;
  - else cost C_p, ran t_m cycles, wasted T - t_m cycles.
Headline metric: cost per 1,000 cycles = 1000 * sum(cost) / sum(cycles run).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np


@dataclass
class CostModel:
    c_planned: float = 20_000.0      # parts + labour, planned
    c_failure: float = 250_000.0     # repair + lost production, unplanned
    lead: int = 15                   # cycles from alert to first maintenance slot
    premature_margin: int = 60       # "replaced early" if > this many cycles left

    def to_dict(self) -> dict:
        return asdict(self)


def replay(lives, maint_cycles, cm: CostModel) -> dict:
    """lives: (n,) failure cycle T per engine.
    maint_cycles: (n,) planned maintenance cycle t_m per engine (np.inf = never).
    """
    T = np.asarray(lives, float)
    tm = np.asarray(maint_cycles, float)
    failed = tm >= T
    cost = np.where(failed, cm.c_failure, cm.c_planned)
    ran = np.where(failed, T, tm)
    wasted = np.where(failed, 0.0, T - tm)
    return {
        "cost_per_1k": 1000 * cost.sum() / ran.sum(),
        "failure_rate": failed.mean(),
        "premature_rate": (wasted > cm.premature_margin).mean(),
        "mean_wasted": wasted.mean(),
        "n": len(T),
        "_cost": cost, "_ran": ran,   # per-engine, for bootstrapping
    }


# ---------------------------------------------------------------- policies
def run_to_failure(lives) -> np.ndarray:
    return np.full(len(lives), np.inf)


def fixed_interval(lives, interval: int) -> np.ndarray:
    """Planned replacement every `interval` cycles (no alert, so no lead time)."""
    return np.full(len(lives), float(interval))


def best_fixed_interval(train_lives, cm: CostModel, grid=None) -> int:
    """Tune the interval on TRAINING lives only."""
    grid = np.arange(50, 400) if grid is None else grid
    costs = [replay(train_lives, fixed_interval(train_lives, i), cm)["cost_per_1k"] for i in grid]
    return int(grid[int(np.argmin(costs))])


def oracle(lives, cm: CostModel) -> np.ndarray:
    """Perfect foresight: maintain on the last safe cycle (T - 1)."""
    return np.asarray(lives, float) - 1


def first_debounced_alert(cycles, lower, theta: float, k: int = 3) -> float:
    """First cycle where lower <= theta for k consecutive readings (np.inf if never)."""
    run = 0
    for c, lo in zip(cycles, lower):
        run = run + 1 if lo <= theta else 0
        if run >= k:
            return float(c)
    return np.inf


def model_policy(per_engine: dict, theta: float, k: int, cm: CostModel):
    """per_engine: {unit: (cycles, lower_bound, life)} -> (lives, maint_cycles)."""
    lives, tm = [], []
    for _, (cyc, lo, life) in sorted(per_engine.items()):
        ta = first_debounced_alert(cyc, lo, theta, k)
        lives.append(life)
        tm.append(ta + cm.lead)
    return np.array(lives, float), np.array(tm, float)


# ---------------------------------------------------------------- statistics
def bootstrap_saving(a: dict, b: dict, n_boot: int = 2000, ci: float = 0.90, seed: int = 0):
    """Relative saving of policy b vs policy a (same engines), resampling ENGINES.

    Returns (point, low, high), where saving = 1 - cost_b / cost_a.
    """
    rng = np.random.default_rng(seed)
    n = len(a["_cost"])
    idx = rng.integers(0, n, size=(n_boot, n))
    ra = a["_cost"][idx].sum(1) / a["_ran"][idx].sum(1)
    rb = b["_cost"][idx].sum(1) / b["_ran"][idx].sum(1)
    s = 1 - rb / ra
    lo, hi = np.quantile(s, [(1 - ci) / 2, 1 - (1 - ci) / 2])
    point = 1 - b["cost_per_1k"] / a["cost_per_1k"]
    return float(point), float(lo), float(hi)