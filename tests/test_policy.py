import numpy as np

from borrowed_time.metrics import nasa_score
from borrowed_time.policy import (
    CostModel, best_fixed_interval, bootstrap_saving, first_debounced_alert,
    fixed_interval, oracle, replay, run_to_failure,
)

CM = CostModel(c_planned=10, c_failure=100, lead=5)


def test_replay_hand_example():
    lives = np.array([100, 200])
    r = replay(lives, np.array([150, 150]), CM)      # engine 1 fails, engine 2 maintained
    assert r["failure_rate"] == 0.5
    assert r["mean_wasted"] == 25                       # (0 + 50) / 2
    assert np.isclose(r["cost_per_1k"], 1000 * 110 / 250)


def test_maintaining_on_the_failure_cycle_counts_as_failure():
    assert replay([100], [100], CM)["failure_rate"] == 1.0
    assert replay([100], [99], CM)["failure_rate"] == 0.0


def test_policy_ordering_oracle_best_rtf_worst():
    lives = np.random.default_rng(0).integers(150, 350, 200)
    cm = CostModel()
    i = best_fixed_interval(lives, cm)
    rtf = replay(lives, run_to_failure(lives), cm)["cost_per_1k"]
    fix = replay(lives, fixed_interval(lives, i), cm)["cost_per_1k"]
    orc = replay(lives, oracle(lives, cm), cm)["cost_per_1k"]
    assert orc < fix < rtf


def test_debounce_needs_k_consecutive():
    cyc = np.arange(1, 9)
    lo = np.array([50, 5, 50, 5, 5, 50, 5, 5])
    assert first_debounced_alert(cyc, lo, theta=10, k=2) == 5
    assert first_debounced_alert(cyc, lo, theta=10, k=3) == np.inf


def test_bootstrap_ci_contains_point():
    lives = np.random.default_rng(1).integers(150, 350, 60)
    cm = CostModel()
    a = replay(lives, run_to_failure(lives), cm)
    b = replay(lives, fixed_interval(lives, 150), cm)
    p, lo, hi = bootstrap_saving(a, b)
    assert lo <= p <= hi


def test_nasa_score_punishes_late_more():
    assert nasa_score([110], [100]) > nasa_score([90], [100]) > 0