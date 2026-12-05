"""Run ablation variants x seeds and write a markdown table.

  python scripts/ablate.py --subset FD004 --seeds 0 1 2 \
      --variant "base:" --variant "window30:--window 30" --variant "ch64:--ch 64"

Each variant is "name:<extra train.py flags>". Results -> results/ablation_<subset>.md
"""
import argparse
import json
import shlex
import subprocess
import sys
from pathlib import Path

import numpy as np

KEYS = ["rmse_raw", "rmse_capped", "nasa_score", "gbm_rmse_raw", "gbm_rmse_capped", "train_seconds"]

ap = argparse.ArgumentParser()
ap.add_argument("--subset", default="FD004")
ap.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
ap.add_argument("--variant", action="append", required=True)
a = ap.parse_args()

rows = []
for v in a.variant:
    name, _, flags = v.partition(":")
    res = []
    for s in a.seeds:
        out = Path("artifacts/ablation") / name
        cmd = [sys.executable, "-m", "borrowed_time.train", "--subset", a.subset, "--seed", str(s),
               "--out", str(out), *shlex.split(flags)]
        print(">>", " ".join(cmd), flush=True)
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
        m = json.loads((out / f"{a.subset}_s{s}" / "metrics.json").read_text())["metrics"]
        res.append([m[k] for k in KEYS])
    r = np.array(res)
    rows.append((name, flags or "(defaults)", r.mean(0), r.std(0)))

lines = [f"# Ablation on {a.subset}, seeds {a.seeds} (mean ± std)", "",
         "| variant | flags | " + " | ".join(KEYS) + " |", "|" + "---|" * (len(KEYS) + 2)]
for name, flags, mu, sd in rows:
    lines.append(f"| {name} | `{flags}` | " + " | ".join(f"{m:.1f} ± {s:.1f}" for m, s in zip(mu, sd)) + " |")
Path("results").mkdir(exist_ok=True)
Path(f"results/ablation_{a.subset}.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))