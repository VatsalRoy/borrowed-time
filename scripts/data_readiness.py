"""Data-readiness report for any CSV with columns: asset_id, cycle, <sensors...>

Usage:
  python scripts/data_readiness.py path/to/file.csv
  python scripts/data_readiness.py --cmapss FD004     # exports C-MAPSS to CSV first
Optional columns: `failed` (1 if the asset ran to failure), `maintenance` (1 on a
row where maintenance happened). If they are missing, the report says so.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def report(df: pd.DataFrame) -> None:
    sensors = [c for c in df.columns if c not in ("asset_id", "cycle", "failed", "maintenance")]
    lives = df.groupby("asset_id")["cycle"]
    steps = df.sort_values(["asset_id", "cycle"]).groupby("asset_id")["cycle"].diff().dropna()
    print(f"Assets:                 {df['asset_id'].nunique()}")
    print(f"Rows:                   {len(df):,}")
    print(f"Sensors/channels:       {len(sensors)}")
    print(f"Cycles per asset:       min {lives.size().min()}, median {int(lives.size().median())}, max {lives.size().max()}")
    print(f"Sampling regularity:    {(steps == 1).mean():.1%} of steps are exactly 1 cycle")
    print(f"Duplicate (asset,cycle):{df.duplicated(['asset_id', 'cycle']).sum()}")
    miss = df[sensors].isna().mean()
    print(f"Missing-data rate:      {miss.mean():.2%} overall (worst: {miss.idxmax()} {miss.max():.2%})")
    const = [s for s in sensors if df[s].std() < 1e-4]
    print(f"Constant channels:      {const or 'none'}")
    if "failed" in df:
        n_fail = df.groupby("asset_id")["failed"].max().sum()
        print(f"Run-to-failure assets:  {n_fail}")
        print(f"Censored assets:        {df['asset_id'].nunique() - n_fail}")
    else:
        print("Run-to-failure assets:  UNKNOWN (no `failed` column: how are failures labelled?)")
    if "maintenance" in df:
        print(f"Maintenance events:     {int(df['maintenance'].sum())}")
    else:
        print("Maintenance log:        NONE (cannot tell repairs from failures; censoring invisible)")
    # crude sensor-drift history: shift in each sensor between first and last 10% of rows by time
    first = df[df["cycle"] <= df["cycle"].quantile(0.1)][sensors].mean()
    last = df[df["cycle"] >= df["cycle"].quantile(0.9)][sensors].mean()
    shift = ((last - first) / (df[sensors].std() + 1e-9)).abs().sort_values(ascending=False)
    print(f"Biggest early-vs-late shift (std units): {shift.head(3).round(2).to_dict()}")


def cmapss_csv(subset: str) -> Path:
    from borrowed_time.data import SENSORS, SETTINGS, download, load_subset
    download()
    train, _ = load_subset(subset)
    out = train.rename(columns={"unit": "asset_id"})[["asset_id", "cycle"] + SETTINGS + SENSORS]
    out["failed"] = (train["rul"] == 0).astype(int)
    path = Path(f"data/{subset}_train.csv")
    out.to_csv(path, index=False)
    return path


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("csv", nargs="?")
    ap.add_argument("--cmapss")
    a = ap.parse_args()
    path = cmapss_csv(a.cmapss) if a.cmapss else Path(a.csv)
    report(pd.read_csv(path))