"""API tests: auth, validation, status codes, persistence across restarts, ROI, metrics, demo."""
import numpy as np
import pytest
from fastapi.testclient import TestClient

from borrowed_time.api import create_app
from borrowed_time.data import SENSORS, SETTINGS, download, load_subset
from borrowed_time.export import write_roi_data

READ, WRITE = {"X-API-Key": "pub"}, {"X-API-Key": "sec"}


@pytest.fixture(scope="module")
def test_df():
    download()
    return load_subset("FD004")[1]


@pytest.fixture(scope="module")
def bundle_dir(bundle, tmp_path_factory):
    """The service-test bundle plus a small fake ROI file."""
    import pandas as pd
    out, _ = bundle
    rng = np.random.default_rng(0)
    rows = []
    for u in range(1, 31):
        life = int(rng.integers(150, 300))
        for c in range(1, life + 1):
            rows.append({"unit": u, "cycle": c, "rul": life - c, "lo": max(0.0, life - c - 8 + rng.normal(0, 4))})
    csv = tmp_path_factory.mktemp("roi") / "sim.csv"
    pd.DataFrame(rows).to_csv(csv, index=False)
    write_roi_data(csv, out)
    return str(out)


def body(df, unit, n, start=0):
    g = df[df["unit"] == unit].sort_values("cycle").iloc[start:start + n]
    return {"readings": [{"cycle": int(r["cycle"]), "settings": r[SETTINGS].tolist(),
                          "sensors": r[SENSORS].tolist()} for _, r in g.iterrows()]}


def client(bundle_dir, **kw):
    app = create_app(bundle=bundle_dir, read_key="pub", write_key="sec", **kw)
    return TestClient(app)


def test_health_and_metrics_are_public(bundle_dir):
    with client(bundle_dir) as c:
        assert c.get("/health").json()["models"] == 2
        assert "bt_readings_total" in c.get("/metrics").text


def test_keys_read_vs_write(bundle_dir, test_df):
    with client(bundle_dir) as c:
        assert c.get("/v1/fleet").status_code == 401
        assert c.get("/v1/fleet", headers={"X-API-Key": "wrong"}).status_code == 403
        assert c.get("/v1/fleet", headers=READ).status_code == 200
        assert c.post("/v1/assets/a/readings", json=body(test_df, 1, 3), headers=READ).status_code == 403
        assert c.post("/v1/assets/a/readings", json=body(test_df, 1, 3), headers=WRITE).status_code == 200
        assert c.get("/v1/fleet", headers=WRITE).status_code == 200      # write key can also read


def test_validation_and_conflicts(bundle_dir, test_df):
    with client(bundle_dir) as c:
        b = body(test_df, 2, 5)
        assert c.post("/v1/assets/e/readings", json=b, headers=WRITE).status_code == 200
        assert c.post("/v1/assets/e/readings", json=b, headers=WRITE).status_code == 409   # old cycles
        bad = {"readings": [dict(b["readings"][0], cycle=99, sensors=[1.0] * 20)]}
        assert c.post("/v1/assets/e/readings", json=bad, headers=WRITE).status_code == 422
        assert c.post("/v1/assets/e/readings", json={"readings": []}, headers=WRITE).status_code == 422
        assert c.post("/v1/assets/bad%20id/readings", json=b, headers=WRITE).status_code == 422
        assert c.get("/v1/assets/nope", headers=READ).status_code == 404
        assert c.post("/v1/assets/e/outcome", json={"kind": "failure"}, headers=WRITE).status_code == 200
        assert c.post("/v1/assets/e/readings", json=body(test_df, 2, 1, 5), headers=WRITE).status_code == 409
        assert c.post("/v1/assets/e/outcome", json={"kind": "exploded"}, headers=WRITE).status_code == 422


def test_state_survives_restart(bundle_dir, test_df, tmp_path):
    db = str(tmp_path / "bt.sqlite")
    with client(bundle_dir, db=db) as c:
        c.post("/v1/assets/p/readings", json=body(test_df, 3, 30), headers=WRITE)
        c.post("/v1/assets/q/readings", json=body(test_df, 4, 10), headers=WRITE)
        c.post("/v1/assets/q/outcome", json={"kind": "maintenance"}, headers=WRITE)
        c.put("/v1/config", json={"theta": 40}, headers=WRITE)
        before = c.get("/v1/assets/p/history", headers=READ).json()["history"]
    with client(bundle_dir, db=db) as c:                                   # a new process
        assert c.get("/health").json()["replayed"] == {"readings": 40, "outcomes": 1, "config_changes": 1}
        assert c.get("/v1/assets/p/history", headers=READ).json()["history"] == before
        assert c.get("/v1/assets/q", headers=READ).json()["closed"] is True
        assert c.get("/v1/config", headers=READ).json()["theta"] == 40
        # readings after the restart use the new trigger; history kept the old one
        c.post("/v1/assets/p/readings", json=body(test_df, 3, 1, 30), headers=WRITE)
        assert len(c.get("/v1/assets/p/history", headers=READ).json()["history"]) == 31


def test_roi_endpoint(bundle_dir):
    with client(bundle_dir) as c:
        r = c.post("/v1/roi", json={"theta": 20, "curve": True}, headers=READ).json()
        assert r["oracle"]["cost_per_1k"] <= r["model"]["cost_per_1k"]
        assert r["inputs"]["n_engines"] == 30 and len(r["theta_curve"]) == 26
        assert c.post("/v1/roi", json={"c_failure": -1}, headers=READ).status_code == 422


def test_cors_only_for_listed_origin(bundle_dir):
    with client(bundle_dir, cors_origins=["https://borrowed-time.vercel.app"]) as c:
        ok = c.options("/v1/fleet", headers={"Origin": "https://borrowed-time.vercel.app",
                                             "Access-Control-Request-Method": "GET"})
        bad = c.options("/v1/fleet", headers={"Origin": "https://evil.example",
                                              "Access-Control-Request-Method": "GET"})
        assert ok.headers.get("access-control-allow-origin") == "https://borrowed-time.vercel.app"
        assert "access-control-allow-origin" not in bad.headers


def test_demo_fleet_clock(bundle_dir, tmp_path):
    with client(bundle_dir, demo=True, demo_data=str(tmp_path / "data"), demo_size=12) as c:
        f = c.get("/v1/fleet", headers=READ).json()
        assert len(f["assets"]) == 12 and "demo" in f
        s = c.post("/v1/demo/advance?cycles=5", headers=READ).json()
        assert s["stats"]["clock"] == 5 and s["fleet_size"] == 12
        assert c.post("/v1/demo/advance?cycles=5", headers=READ).status_code == 429   # rate limit
        aid = f["assets"][0]["asset_id"]
        assert "ground_truth_demo_only" in c.get(f"/v1/assets/{aid}?truth=true", headers=READ).json()
        assert c.post("/v1/demo/advance?cycles=500", headers=READ).status_code == 422
    with client(bundle_dir) as c:
        assert c.post("/v1/demo/advance", headers=READ).status_code == 404