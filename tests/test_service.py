"""Service tests. They build a small throwaway bundle from untrained models,
so they run anywhere (CI included) without the trained artifacts."""
import numpy as np
import pytest
import torch

from borrowed_time.data import SENSORS, SETTINGS, Preprocessor, download, load_subset, window_array
from borrowed_time.export import build_bundle
from borrowed_time.model import RULNet
from borrowed_time.service import (
    AssetClosedError, FleetService, InvalidReadingError, NumpyPreprocessor, OutOfOrderError,
    UnknownAssetError, windows_at,
)

WINDOW = 50


@pytest.fixture(scope="session")
def data():
    download()
    return load_subset("FD004")


@pytest.fixture(scope="session")
def bundle(tmp_path_factory, data):
    train, _ = data
    torch.manual_seed(0)
    models = []
    for i in range(2):                                   # 2 models keep the test fast
        units = train["unit"].unique()[i::2]
        pre = Preprocessor(6).fit(train[train["unit"].isin(units)], seed=i)
        models.append((RULNet(len(pre.features), 32, 0.2, "group").eval(), pre))
    cal = {"alpha": 0.2, "edges": [30, 60, 90], "mondrian": True, "q_hat": [1.0, 2.0, 3.0, 4.0],
           "n_per_bucket": [1, 1, 1, 1], "theta": 25, "k": 3, "cap": 125,
           "cost_model": {"c_planned": 20000, "c_failure": 250000, "lead": 15, "premature_margin": 60}}
    out = tmp_path_factory.mktemp("bundle")
    meta = build_bundle(models, cal, out, "FD004", WINDOW, 125)
    return out, meta


def readings(df, unit, n=None, offset=None):
    g = df[df["unit"] == unit].sort_values("cycle")
    g = g if n is None else g.head(n)
    rows = []
    for _, r in g.iterrows():
        se = r[SENSORS].to_numpy(float).copy()
        if offset:
            se[SENSORS.index(offset[0])] += offset[1]
        rows.append({"cycle": int(r["cycle"]), "settings": r[SETTINGS].tolist(), "sensors": se.tolist()})
    return rows


def test_onnx_parity_recorded_for_every_model(bundle):
    _, meta = bundle
    assert all(p["max_abs_err"] < 1e-4 and not p["quantiles_cross"] for p in meta["parity"])


def test_numpy_preprocessor_matches_training_preprocessor(data, bundle):
    train, _ = data
    p = Preprocessor(6).fit(train, seed=0)
    q = NumpyPreprocessor(p.to_dict())
    g = train.head(500)
    assert np.allclose(q.transform(g[SETTINGS].to_numpy(), g[SENSORS].to_numpy()),
                       p.transform_array(g[SETTINGS].to_numpy(), g[SENSORS].to_numpy()), atol=1e-5)


def test_windows_at_matches_training_windows():
    x = np.random.default_rng(0).normal(size=(37, 4))
    assert np.array_equal(windows_at(x, np.arange(37), 10), window_array(x, 10))


def test_streaming_equals_batch(bundle, data):
    _, test = data
    svc = FleetService(bundle[0])
    r = readings(test, 1, 40)
    svc.ingest("batch", r)
    for x in r:
        svc.ingest("stream", [x])
    a, b = svc.history("batch"), svc.history("stream")
    assert [p["q50"] for p in a] == pytest.approx([p["q50"] for p in b], abs=1e-3)


def test_rejects_bad_input_and_out_of_order(bundle, data):
    _, test = data
    svc = FleetService(bundle[0])
    r = readings(test, 2, 5)
    svc.ingest("e", r)
    with pytest.raises(OutOfOrderError):
        svc.ingest("e", [r[-1]])                                   # same cycle again
    bad = dict(r[0], cycle=999, sensors=r[0]["sensors"][:-1])
    with pytest.raises(InvalidReadingError):
        svc.ingest("e", [bad])                                     # 20 sensors
    nan = dict(r[0], cycle=999, sensors=[float("nan")] * 21)
    with pytest.raises(InvalidReadingError):
        svc.ingest("e", [nan])
    with pytest.raises(UnknownAssetError):
        svc.asset("nope")
    assert len(svc.history("e")) == 5                              # nothing half-written


def test_alert_needs_k_readings_and_is_latched(bundle, data):
    _, test = data
    svc = FleetService(bundle[0])
    svc.set_config(theta=125, k=3)                                 # every reading is flagged
    r = readings(test, 3, 6)
    statuses = [svc.ingest("e", [x])["status"] for x in r[:3]]
    assert statuses == ["WATCH", "WATCH", "ALERT"]
    svc.set_config(theta=0)                                        # nothing flagged any more
    assert svc.ingest("e", r[3:])["status"] == "ALERT"             # still latched
    assert svc.fleet()["counters"]["alerts"] == 1


def test_failure_scores_predictions_maintenance_is_censored(bundle, data):
    _, test = data
    svc = FleetService(bundle[0])
    svc.ingest("f", readings(test, 4, 20))
    svc.ingest("m", readings(test, 5, 20))
    assert svc.record_outcome("f", "failure")["predictions_scored"] == 20
    assert svc.record_outcome("m", "maintenance")["predictions_scored"] == 0
    assert svc.performance()["n_scored"] == 20
    with pytest.raises(AssetClosedError):
        svc.ingest("f", readings(test, 4)[20:21])


def test_explanation_names_real_sensors(bundle, data):
    _, test = data
    svc = FleetService(bundle[0])
    svc.ingest("e", readings(test, 6, 60))
    ex = svc.asset("e", explain=True)["explanation"]
    assert len(ex) == 5 and {e["sensor"] for e in ex} <= set(svc.features)


def test_drift_needs_enough_assets_stays_stable_and_flags_an_offset(bundle, data):
    _, test = data
    svc = FleetService(bundle[0])
    units = test["unit"].unique()
    for u in units[:5]:
        svc.ingest(f"e{u}", readings(test, u, 30))
    assert svc.drift()["status"] == "insufficient_data"

    healthy = FleetService(bundle[0])
    for u in units[:20]:
        healthy.ingest(f"e{u}", readings(test, u, 30))
    rep = healthy.drift()
    assert rep["status"] == "stable", rep

    # +3 condition-std offset on s11 (a calibration error), every asset
    std_s11 = healthy.models[0][0].std[:, SENSORS.index("s11")].mean()
    broken = FleetService(bundle[0])
    for u in units[:20]:
        broken.ingest(f"e{u}", readings(test, u, 30, offset=("s11", 3 * std_s11)))
    rep = broken.drift()
    assert rep["status"] == "action" and rep["worst_sensor"] == "s11", rep