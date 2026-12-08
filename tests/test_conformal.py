import numpy as np

from borrowed_time.conformal import Calibrator, bucket_of, conformal_quantile, coverage_by_true_bucket
from borrowed_time.roi import annual_saving


def test_conformal_quantile_rank():
    s = np.arange(1, 10)                     # n=9, alpha=0.2 -> ceil(10*0.8)=8th smallest
    assert conformal_quantile(s, 0.2) == 8


def test_cqr_hits_target_coverage_on_exchangeable_data():
    rng = np.random.default_rng(0)
    n = 20_000
    q50 = rng.uniform(0, 125, n)
    y = np.maximum(q50 + rng.normal(0, 10, n), 0)    # real RUL is never negative
    q10, q90 = q50 - 3, q50 + 3              # far too narrow on purpose
    c = Calibrator(0.2, mondrian=False).fit(q10[:n // 2], q50[:n // 2], q90[:n // 2], y[:n // 2])
    lo, hi = c.interval(q10[n // 2:], q50[n // 2:], q90[n // 2:])
    cov = np.mean((y[n // 2:] >= lo) & (y[n // 2:] <= hi))
    assert 0.78 < cov < 0.82


def test_mondrian_fixes_bucket_with_bigger_errors():
    rng = np.random.default_rng(1)
    n = 20_000
    q50 = rng.uniform(0, 125, n)
    noise = np.where(q50 <= 30, 25, 5)               # end of life is much harder
    y = np.maximum(q50 + rng.normal(0, 1, n) * noise, 0)
    q10, q90 = q50 - 1, q50 + 1
    h = n // 2
    res = {}
    for mond in (False, True):
        c = Calibrator(0.2, mondrian=mond).fit(q10[:h], q50[:h], q90[:h], y[:h])
        lo, hi = c.interval(q10[h:], q50[h:], q90[h:])
        m = q50[h:] <= 30
        res[mond] = np.mean((y[h:][m] >= lo[m]) & (y[h:][m] <= hi[m]))
    assert res[False] < 0.6 and res[True] > 0.75


def test_small_bucket_falls_back_to_global():
    q50 = np.r_[np.full(5, 10.0), np.full(500, 100.0)]
    y = q50 + 1
    c = Calibrator(0.2).fit(q50 - 1, q50, q50 + 1, y)
    assert c.n_per_bucket[0] == 5 and c.q_hat[0] == conformal_quantile(np.zeros(505), 0.2)


def test_bucket_edges_and_roundtrip():
    assert list(bucket_of([10, 30, 31, 60, 90, 91])) == [0, 0, 1, 1, 2, 3]
    c = Calibrator(0.2).fit(np.zeros(100), np.full(100, 50.0), np.ones(100), np.full(100, 0.5))
    assert Calibrator.from_dict(c.to_dict()).q_hat == c.q_hat


def test_coverage_report_and_roi():
    cov = coverage_by_true_bucket(np.zeros(4), np.full(4, 50), np.array([10, 40, 70, 100]))
    assert cov["all"] == 0.5 and cov["0-30"] == 1.0 and cov["60-90"] == 0.0
    r = annual_saving(200_000, 100_000, fleet_size=10, cycles_per_asset_per_year=1000)
    assert r["saving_per_year"] == 1_000_000 and r["saving_pct"] == 0.5