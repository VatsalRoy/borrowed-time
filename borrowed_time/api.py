"""Borrowed Time HTTP API (FastAPI). Run locally:

  BT_BUNDLE=bundle BT_DEMO=1 uvicorn borrowed_time.api:create_app_from_env --factory --port 8000
  open http://localhost:8000/docs

Environment variables
  BT_BUNDLE        bundle folder (default: bundle)
  BT_DB            SQLite path (default: data/borrowed_time.sqlite; demo mode uses memory)
  BT_READ_KEY      key that may read and use the demo controls (public in a browser app)
  BT_WRITE_KEY     key that may also ingest readings, record outcomes, change config (secret)
  BT_CORS_ORIGINS  comma-separated browser origins allowed to call the API
  BT_DEMO          1 = seed a live fleet of unseen NASA test engines + fleet clock
  BT_DEMO_DATA     folder with test_FD004.txt / RUL_FD004.txt (default: data)
  BT_DEMO_SIZE     demo fleet size (default 40)
If no keys are set the API is open (local development only).
"""
from __future__ import annotations

import os
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Path, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, CollectorRegistry, Counter, Gauge, Histogram, generate_latest
from prometheus_client.core import CounterMetricFamily
from pydantic import BaseModel, Field, field_validator

from .roi import RoiSimulator
from .service import (AssetClosedError, FleetService, InvalidReadingError, OutOfOrderError, ServiceError,
                      UnknownAssetError)
from .store import Store

VERSION = "1.0.0"


# ------------------------------------------------------------------ request bodies
class Reading(BaseModel):
    cycle: int = Field(ge=0, description="operating cycle, strictly increasing per asset")
    settings: list[float] = Field(min_length=3, max_length=3, description="3 operational settings")
    sensors: list[float] = Field(min_length=21, max_length=21, description="21 sensor values")

    @field_validator("settings", "sensors")
    @classmethod
    def finite(cls, v):
        if any(x != x or x in (float("inf"), float("-inf")) for x in v):
            raise ValueError("NaN or infinite values are rejected, not guessed")
        return v


class ReadingBatch(BaseModel):
    readings: list[Reading] = Field(min_length=1, max_length=1000)


class Outcome(BaseModel):
    kind: Literal["failure", "maintenance"]
    cycle: int | None = Field(default=None, ge=0, description="defaults to the last reading's cycle")


class ConfigUpdate(BaseModel):
    theta: float | None = Field(default=None, ge=0, le=125)
    k: int | None = Field(default=None, ge=1, le=20)
    lead: int | None = Field(default=None, ge=0, le=200)


class RoiRequest(BaseModel):
    c_planned: float = Field(20_000, gt=0)
    c_failure: float = Field(250_000, gt=0)
    lead: int = Field(15, ge=0, le=100)
    theta: float = Field(25, ge=0, le=125)
    k: int = Field(3, ge=1, le=10)
    fleet_size: int = Field(100, ge=1, le=100_000)
    cycles_per_year: int = Field(1_000, ge=1, le=100_000)
    curve: bool = False


# ------------------------------------------------------------------ metrics
class ServiceCounters:
    """Counters read straight from the service, so demo, replay and API traffic all count."""

    def __init__(self, svc: FleetService):
        self.svc = svc

    def collect(self):
        help_ = {"readings": "Readings accepted", "alerts": "Assets that entered ALERT",
                 "failures": "Failures recorded", "maintenance": "Maintenance recorded"}
        for key, text in help_.items():
            yield CounterMetricFamily(f"bt_{key}", text, value=self.svc.counters[key])


class Metrics:
    def __init__(self, svc: FleetService):
        self.registry = r = CollectorRegistry()
        r.register(ServiceCounters(svc))
        self.rejected = Counter("bt_rejected_total", "Requests rejected", ["reason"], registry=r)
        self.ingest = Histogram("bt_ingest_seconds", "Ingest latency", registry=r,
                                buckets=(.001, .0025, .005, .01, .025, .05, .1, .25, .5, 1))
        self.assets = Gauge("bt_assets", "Open assets by status", ["status"], registry=r)
        self.drift = Gauge("bt_drift_worst_psi", "Worst onboarding PSI", registry=r)
        self.coverage = Gauge("bt_interval_coverage", "Rolling 80% interval coverage on scored outcomes", registry=r)
        self.mae = Gauge("bt_rolling_mae_cycles", "Rolling MAE (cycles) on scored outcomes", registry=r)


# ------------------------------------------------------------------ app factory
def create_app(bundle: str = "bundle", db: str = ":memory:", read_key: str | None = None,
               write_key: str | None = None, cors_origins: list[str] | None = None,
               demo: bool = False, demo_data: str = "data", demo_size: int = 40) -> FastAPI:
    state: dict = {}

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        t0 = time.time()
        svc = FleetService(bundle)
        store = Store(":memory:" if demo else db)
        replayed = store.replay(svc)
        state.update(svc=svc, store=store, metrics=Metrics(svc), demo=None, last_demo=0.0,
                     roi=RoiSimulator(f"{bundle}/roi_predictions.npz") if os.path.exists(
                         f"{bundle}/roi_predictions.npz") else None)
        if demo:
            from .demo import DemoFleet, download
            download(demo_data)
            state["demo"] = DemoFleet(svc, demo_data, demo_size)
            state["demo"].seed()
        state["startup"] = {"seconds": round(time.time() - t0, 2), "replayed": replayed}
        yield

    app = FastAPI(title="Borrowed Time", version=VERSION, lifespan=lifespan,
                  description="Remaining-useful-life predictions, calibrated 80% intervals and "
                              "dollar-tuned maintenance alerts for a fleet of machines.")
    if cors_origins:
        app.add_middleware(CORSMiddleware, allow_origins=cors_origins, allow_methods=["GET", "POST", "PUT"],
                           allow_headers=["X-API-Key", "Content-Type"])

    # -------------------------------------------------------------- auth
    def check(level: Literal["read", "write"]):
        def dep(x_api_key: Annotated[str | None, Header()] = None):
            if not (read_key or write_key):
                return                                            # open: local development
            if x_api_key is None:
                raise HTTPException(401, "missing X-API-Key header")
            if x_api_key == write_key:
                return
            if level == "read" and x_api_key == read_key:
                return
            raise HTTPException(403, "this key may not perform this action")
        return Depends(dep)

    READ, WRITE = check("read"), check("write")

    # -------------------------------------------------------------- errors -> status codes
    @app.exception_handler(ServiceError)
    async def service_error(request: Request, exc: ServiceError):
        code = {OutOfOrderError: 409, AssetClosedError: 409, UnknownAssetError: 404,
                InvalidReadingError: 422}.get(type(exc), 400)
        state["metrics"].rejected.labels(type(exc).__name__).inc()
        return JSONResponse({"detail": str(exc)}, status_code=code)

    svc = lambda: state["svc"]  # noqa: E731

    # -------------------------------------------------------------- endpoints
    @app.get("/health", tags=["ops"])
    def health():
        s = svc()
        return {"status": "ok", "version": VERSION, "models": len(s.models), "assets": len(s.assets),
                "demo": state["demo"] is not None, "auth": bool(read_key or write_key), **state["startup"]}

    @app.get("/metrics", tags=["ops"], include_in_schema=False)
    def metrics():
        m, s = state["metrics"], svc()
        f = s.fleet()
        for k, v in f["counts"].items():
            m.assets.labels(k).set(v)
        d = s.drift()
        m.drift.set(d.get("worst_psi", 0.0) if d["status"] != "insufficient_data" else 0.0)
        p = s.performance()
        if p["n_scored"]:
            m.coverage.set(p["interval_coverage"]); m.mae.set(p["rolling_mae_cycles"])
        return Response(generate_latest(m.registry), media_type=CONTENT_TYPE_LATEST)

    @app.post("/v1/assets/{asset_id}/readings", tags=["assets"], dependencies=[WRITE])
    def ingest(asset_id: Annotated[str, Path(max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")], body: ReadingBatch):
        rows = [r.model_dump() for r in body.readings]
        with state["metrics"].ingest.time():
            out = svc().ingest(asset_id, rows)
        state["store"].add_readings(asset_id, rows)
        return out

    @app.get("/v1/assets/{asset_id}", tags=["assets"], dependencies=[READ])
    def get_asset(asset_id: str, explain: bool = False, truth: bool = False):
        out = svc().asset(asset_id, explain=explain)
        if truth and state["demo"] is not None:
            out["ground_truth_demo_only"] = state["demo"].truth(asset_id)
        return out

    @app.get("/v1/assets/{asset_id}/history", tags=["assets"], dependencies=[READ])
    def history(asset_id: str):
        return {"asset_id": asset_id, "history": svc().history(asset_id)}

    @app.post("/v1/assets/{asset_id}/outcome", tags=["assets"], dependencies=[WRITE])
    def outcome(asset_id: str, body: Outcome):
        out = svc().record_outcome(asset_id, body.kind, body.cycle)
        state["store"].add_outcome(asset_id, body.kind, out["outcome"]["cycle"])
        return out

    @app.get("/v1/fleet", tags=["fleet"], dependencies=[READ])
    def fleet(include_closed: bool = False):
        f = svc().fleet()
        if not include_closed:
            f["assets"] = [a for a in f["assets"] if not a["closed"]]
        if state["demo"] is not None:
            f["demo"] = state["demo"].state()
        return f

    @app.get("/v1/drift", tags=["monitoring"], dependencies=[READ])
    def drift():
        return svc().drift()

    @app.get("/v1/performance", tags=["monitoring"], dependencies=[READ])
    def performance():
        return svc().performance()

    @app.get("/v1/config", tags=["config"], dependencies=[READ])
    def get_config():
        s = svc()
        return {**s.config, "cost_model": s.cost_model, "window": s.window, "features": s.features}

    @app.put("/v1/config", tags=["config"], dependencies=[WRITE])
    def put_config(body: ConfigUpdate):
        cfg = svc().set_config(**body.model_dump())
        state["store"].save_config(cfg)
        return cfg

    @app.post("/v1/roi", tags=["roi"], dependencies=[READ])
    def roi(body: RoiRequest):
        if state["roi"] is None:
            raise HTTPException(503, "ROI data not in bundle")
        return state["roi"].run(**body.model_dump())

    # -------------------------------------------------------------- demo controls
    def demo_or_404():
        if state["demo"] is None:
            raise HTTPException(404, "demo mode is off")
        return state["demo"]

    @app.post("/v1/demo/advance", tags=["demo"], dependencies=[READ])
    def demo_advance(cycles: Annotated[int, Query(ge=1, le=50)] = 10):
        d = demo_or_404()
        now = time.time()
        if now - state["last_demo"] < 0.5:                     # crude rate limit for a public button
            raise HTTPException(429, "fleet clock is busy, try again in a moment")
        state["last_demo"] = now
        return d.advance(cycles)

    @app.get("/v1/demo", tags=["demo"], dependencies=[READ])
    def demo_state():
        return demo_or_404().state()

    return app


def create_app_from_env() -> FastAPI:
    e = os.environ.get
    demo = e("BT_DEMO", "0") == "1"
    origins = [o.strip() for o in e("BT_CORS_ORIGINS", "").split(",") if o.strip()]
    return create_app(bundle=e("BT_BUNDLE", "bundle"), db=e("BT_DB", "data/borrowed_time.sqlite"),
                      read_key=e("BT_READ_KEY") or None, write_key=e("BT_WRITE_KEY") or None,
                      cors_origins=origins, demo=demo, demo_data=e("BT_DEMO_DATA", "data"),
                      demo_size=int(e("BT_DEMO_SIZE", "40")))