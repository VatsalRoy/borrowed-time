"""SQLite persistence as an ordered EVENT LOG (event sourcing). Standard library only.

Every accepted ingest batch, outcome and config change is appended as one event.
On startup the events are replayed in their original order into a fresh FleetService,
so history is rebuilt with the settings that applied at the time (a config change
never rewrites past statuses).
"""
from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('readings', 'outcome', 'config')),
    asset_id TEXT,
    payload TEXT NOT NULL,
    received_at REAL NOT NULL);
"""


class Store:
    def __init__(self, path: str | Path = ":memory:"):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(path), check_same_thread=False)
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.executescript(SCHEMA)
        self.lock = threading.Lock()

    def _append(self, kind: str, asset_id: str | None, payload) -> None:
        with self.lock, self.conn:
            self.conn.execute("INSERT INTO events (kind, asset_id, payload, received_at) VALUES (?,?,?,?)",
                              (kind, asset_id, json.dumps(payload), time.time()))

    def add_readings(self, asset_id: str, readings: list[dict]) -> None:
        self._append("readings", asset_id, readings)

    def add_outcome(self, asset_id: str, kind: str, cycle: int | None) -> None:
        self._append("outcome", asset_id, {"kind": kind, "cycle": cycle})

    def save_config(self, config: dict) -> None:
        self._append("config", None, config)

    def replay(self, service) -> dict:
        counts = {"readings": 0, "outcomes": 0, "config_changes": 0}
        for kind, asset_id, payload in self.conn.execute(
                "SELECT kind, asset_id, payload FROM events ORDER BY seq"):
            p = json.loads(payload)
            if kind == "readings":
                service.ingest(asset_id, p); counts["readings"] += len(p)
            elif kind == "outcome":
                service.record_outcome(asset_id, p["kind"], p["cycle"]); counts["outcomes"] += 1
            else:
                service.set_config(**p); counts["config_changes"] += 1
        return counts