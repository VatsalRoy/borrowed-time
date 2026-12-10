"""Feed the API like a plant gateway would, and measure latency.

  python scripts/replay.py --url http://localhost:8000 --key <write key> --engines 20
  python scripts/replay.py --url https://<you>-borrowed-time.hf.space --key ... --engines 5

Sends NASA FD004 TEST engines (never seen by any model) one reading per request,
interleaved across engines like a live fleet. Standard library + numpy only.
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from borrowed_time.demo import download, load_engines  # noqa: E402


def call(url, key, method="GET", body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={"X-API-Key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:8000")
    ap.add_argument("--key", default="")
    ap.add_argument("--engines", type=int, default=20)
    ap.add_argument("--prefix", default="replay")
    a = ap.parse_args()

    engines = load_engines(download("data"))
    units = list(engines)[:a.engines]
    pos = {u: 0 for u in units}
    lat, codes, alerts = [], {}, {}
    t_start = time.time()
    while any(pos[u] < len(engines[u]["cycles"]) for u in units):
        for u in units:
            e, i = engines[u], pos[u]
            if i >= len(e["cycles"]):
                continue
            r = {"cycle": int(e["cycles"][i]), "settings": e["settings"][i].tolist(),
                 "sensors": e["sensors"][i].tolist()}
            t0 = time.perf_counter()
            code, out = call(f"{a.url}/v1/assets/{a.prefix}-{u:03d}/readings", a.key, "POST", {"readings": [r]})
            lat.append((time.perf_counter() - t0) * 1000)
            codes[code] = codes.get(code, 0) + 1
            if code == 200 and out["status"] == "ALERT" and u not in alerts:
                alerts[u] = (out["alert_cycle"], e["true_failure_cycle"])
            pos[u] += 1
    wall = time.time() - t_start

    lat = np.array(lat)
    print(f"{len(lat)} requests in {wall:.1f}s ({len(lat) / wall:.0f} requests/s, one at a time)")
    print(f"latency ms: p50 {np.percentile(lat, 50):.1f}, p95 {np.percentile(lat, 95):.1f}, "
          f"p99 {np.percentile(lat, 99):.1f}; status codes {codes}")
    print(f"{len(alerts)} of {len(units)} engines raised an ALERT while their data lasted:")
    for u, (ac, F) in sorted(alerts.items()):
        print(f"  engine {u:3d}: alert at cycle {ac}, true failure at {F} -> {F - ac} cycles of warning")