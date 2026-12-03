"""Score the three baselines on one subset, several seeds.

  python scripts/baselines.py --subset FD004 --seeds 0 1 2
Writes results/baselines_<subset>.json and prints a summary table.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from borrowed_time.data import N_CONDITIONS, Preprocessor, download, load_subset, make_windows, split_units  # noqa: E402
from borrowed_time.gbm import fit_gbm, predict_gbm  # noqa: E402
from borrowed_time.metrics import mae, nasa_score, rmse  # noqa: E402
from borrowed_time.policy import (  # noqa: E402
    CostModel, best_fixed_interval, bootstrap_saving, fixed_interval, oracle, replay, run_to_failure,
)


def one_seed(subset: str, seed: int, cm: CostModel, window: int = 30, cap: int = 125) -> dict:
    train, test = load_subset(subset)
    split = split_units(train["unit"].unique(), seed=seed)
    lives = train.groupby("unit")["cycle"].max()
    train_lives = lives.loc[split["train"]].to_numpy()
    sim_lives = lives.loc[split["sim"]].to_numpy()

    # --- policy baselines (tuned on train engines, scored on untouched sim engines)
    interval = best_fixed_interval(train_lives, cm)
    r_rtf = replay(sim_lives, run_to_failure(sim_lives), cm)
    r_fix = replay(sim_lives, fixed_interval(sim_lives, interval), cm)
    r_orc = replay(sim_lives, oracle(sim_lives, cm), cm)

    # --- GBM accuracy baseline (fit on train engines, scored on NASA test last windows)
    pre = Preprocessor(N_CONDITIONS[subset]).fit(train[train["unit"].isin(split["train"])], seed=seed)
    tr_norm = pre.transform(train)
    Xtr, _, ytr, _, _ = make_windows(tr_norm, pre.features, window, cap, units=split["train"])
    Xte, yte_raw, yte_cap, _, _ = make_windows(pre.transform(test), pre.features, window, cap, last_only=True)
    gbm = fit_gbm(Xtr, ytr, seed=seed)
    p = predict_gbm(gbm, Xte)

    return {
        "seed": seed,
        "fixed_interval": interval,
        "cost_per_1k": {k: v["cost_per_1k"] for k, v in
                        {"run_to_failure": r_rtf, "fixed": r_fix, "oracle": r_orc}.items()},
        "fixed_failure_rate": r_fix["failure_rate"],
        "fixed_vs_rtf_saving": bootstrap_saving(r_rtf, r_fix, seed=seed),
        "oracle_vs_fixed_saving": bootstrap_saving(r_fix, r_orc, seed=seed),
        "gbm": {"rmse_raw": rmse(p, yte_raw), "rmse_capped": rmse(p, yte_cap),
                "mae_raw": mae(p, yte_raw), "nasa_score": nasa_score(p, yte_raw)},
    }


def ms(vals) -> str:
    v = np.asarray(vals, float)
    return f"{v.mean():,.1f} ± {v.std():,.1f}"


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--subset", default="FD004")
    ap.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
    a = ap.parse_args()
    download()
    cm = CostModel()
    rows = [one_seed(a.subset, s, cm) for s in a.seeds]

    Path("results").mkdir(exist_ok=True)
    out = Path(f"results/baselines_{a.subset}.json")
    out.write_text(json.dumps({"cost_model": cm.to_dict(), "runs": rows}, indent=1))

    print(f"\n{a.subset}, seeds {a.seeds}, costs {cm.to_dict()}")
    print(f"Best fixed interval (cycles):   {[r['fixed_interval'] for r in rows]}")
    for k in ("run_to_failure", "fixed", "oracle"):
        print(f"Cost per 1k cycles, {k:15s} ${ms([r['cost_per_1k'][k] for r in rows])}")
    print(f"Fixed-interval failure rate:    {ms([100 * r['fixed_failure_rate'] for r in rows])} %")
    print(f"Oracle saving vs fixed (point): {ms([100 * r['oracle_vs_fixed_saving'][0] for r in rows])} %  <- the most any model can win")
    g = [r["gbm"] for r in rows]
    print(f"GBM RMSE raw / capped:          {ms([x['rmse_raw'] for x in g])} / {ms([x['rmse_capped'] for x in g])}")
    print(f"GBM NASA score:                 {ms([x['nasa_score'] for x in g])}")
    print(f"Saved {out}")