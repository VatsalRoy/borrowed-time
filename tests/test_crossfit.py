import numpy as np

from scripts.crossfit import THETAS, fold_units, pick_theta


def test_folds_are_disjoint_complete_and_balanced():
    folds = fold_units(np.arange(1, 250))
    allu = np.concatenate(folds)
    assert len(allu) == len(set(allu)) == 249
    assert max(map(len, folds)) - min(map(len, folds)) <= 1


def test_edge_trigger_sits_on_the_cliff_robust_keeps_a_margin():
    fail = np.where(THETAS < 20, 0.5, 0.0)          # failures stop at theta=20
    cost = 100.0 + np.abs(THETAS - 20)              # cheapest right at the cliff
    assert pick_theta(cost, fail, margin=0) == 20
    assert pick_theta(cost, fail, margin=5) == 25   # 5 safe cycles below it


def test_no_feasible_theta_falls_back_to_most_cautious():
    assert pick_theta(np.ones(len(THETAS)), np.ones(len(THETAS))) == THETAS[-1]