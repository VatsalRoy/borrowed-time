"""Phase 4: calibrate intervals, tune the alert trigger, replay dollars.

  python scripts/evaluate_policy.py --subset FD004 --seeds 0 1 2

Uses artifacts/<subset>_s<seed>/preds.npz from train.py. Rules:
  - conformal correction and trigger are fitted on CAL engines only;
  - SIM engines are touched once, for the final replay;
  - fixed interval is tuned on TRAIN engine lives (as in Phase 2).
Writes calibration.json + sim_predictions.csv into each artifact folder,
and results/policy_<subset>.md.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from borrowed_time.conformal import Calibrator, coverage_by_true_bucket, save_calibration  # noqa: E402
from borrowed_time.data import load_subset  # noqa: E402
from borrowed_time.policy import (  # noqa: E402
    CostModel, best_fixed_interval, bootstrap_saving, fixed_interval, model_policy, oracle,
    replay, run_to_failure,
)
from borrowed_time.roi import annual_saving  # noqa: E402

CAP, ALPHA, K = 125, 0.2, 3
THETAS = np.arange(0, 126)


def per_engine(d: dict, part: str, lower: np.ndarray) -> dict:
    """{unit: (cycles, lower_bound, life)}, windows sorted by cycle."""
    out = {}
    for u in np.unique(d[f"{part}_unit"]):
        m = d[f"{part}_unit"] == u
        o = np.argsort(d[f"{part}_cycle"][m])
        cyc, lo = d[f"{part}_cycle"][m][o], lower[m][o]
        life = float(cyc[-1] + d[f"{part}_rul"][m][o][-1])
        out[int(u)] = (cyc, lo, life)
    return out


def tune_theta(eng: dict, cm: CostModel, k: int = K, max_fail: float = 0.05) -> int:
    """Cheapest trigger on CAL engines whose failure rate stays within the risk limit."""
    best, best_cost = None, np.inf
    for th in THETAS:
        r = replay(*model_policy(eng, th, k, cm), cm)
        if r["failure_rate"] <= max_fail and r["cost_per_1k"] < best_cost:
            best, best_cost = int(th), r["cost_per_1k"]
    return best if best is not None else int(THETAS[-1])


def one_seed(subset: str, seed: int, cm: CostModel) -> dict:
    art = Path(f"artifacts/{subset}_s{seed}")
    d = dict(np.load(art / "preds.npz"))
    split = json.loads((art / "metrics.json").read_text())["split"]
    y_cal = np.minimum(d["cal_rul"], CAP)
    y_sim = np.minimum(d["sim_rul"], CAP)
    y_test = np.minimum(d["test_rul"], CAP)

    # --- 1. calibration: global vs Mondrian, fitted on CAL windows
    cals = {"global": Calibrator(ALPHA, mondrian=False), "mondrian": Calibrator(ALPHA, mondrian=True)}
    cov = {}
    for name, c in cals.items():
        c.fit(d["cal_q10"], d["cal_q50"], d["cal_q90"], y_cal)
        lo, hi = c.interval(d["sim_q10"], d["sim_q50"], d["sim_q90"])
        cov[name] = coverage_by_true_bucket(lo, hi, y_sim)
        lo_t, hi_t = c.interval(d["test_q10"], d["test_q50"], d["test_q90"])
        cov[name]["test_last_window"] = float(np.mean((y_test >= lo_t) & (y_test <= hi_t)))
        cov[name]["mean_width_sim"] = float(np.mean(hi - lo))
    cov["raw_q10_q90"] = coverage_by_true_bucket(d["sim_q10"], d["sim_q90"], y_sim)

    # --- 2. policies. Which number does the alert watch? (H2/H3)
    signals = {
        "median (q50)": ("q50", None),
        "raw q10": ("q10", None),
        "global CQR lower": ("q10", cals["global"]),
        "Mondrian CQR lower": ("q10", cals["mondrian"]),
    }

    def lower(part, key, cal):
        if cal is None:
            return d[f"{part}_{key}"]
        return cal.interval(d[f"{part}_q10"], d[f"{part}_q50"], d[f"{part}_q90"])[0]

    train_df, _ = load_subset(subset)
    lives = train_df.groupby("unit")["cycle"].max()
    interval = best_fixed_interval(lives.loc[split["train"]].to_numpy(), cm)
    sim_lives = np.array([v[2] for v in per_engine(d, "sim", d["sim_q50"]).values()])

    res = {
        "run_to_failure": replay(sim_lives, run_to_failure(sim_lives), cm),
        f"fixed every {interval}": replay(sim_lives, fixed_interval(sim_lives, interval), cm),
        "oracle": replay(sim_lives, oracle(sim_lives, cm), cm),
    }
    thetas = {}
    for name, (key, cal) in signals.items():
        th = tune_theta(per_engine(d, "cal", lower("cal", key, cal)), cm)
        thetas[name] = th
        res[f"model: {name}"] = replay(*model_policy(per_engine(d, "sim", lower("sim", key, cal)), th, K, cm), cm)

    fixed = res[f"fixed every {interval}"]
    rows = []
    for name, r in res.items():
        p, lo_, hi_ = bootstrap_saving(fixed, r, seed=seed)
        rows.append({"seed": seed, "policy": name, "theta": thetas.get(name.replace("model: ", "")),
                     "cost_per_1k": r["cost_per_1k"], "failure_rate": r["failure_rate"],
                     "premature_rate": r["premature_rate"], "mean_wasted": r["mean_wasted"],
                     "saving_vs_fixed": p, "ci_lo": lo_, "ci_hi": hi_})

    # --- 3. save what the service + dashboard need
    mc = cals["mondrian"]
    save_calibration(art / "calibration.json", mc, {
        "theta": thetas["Mondrian CQR lower"], "k": K, "cap": CAP, "cost_model": cm.to_dict(),
        "fixed_interval": interval})
    lo_s, hi_s = mc.interval(d["sim_q10"], d["sim_q50"], d["sim_q90"])
    pd.DataFrame({"unit": d["sim_unit"], "cycle": d["sim_cycle"], "rul": d["sim_rul"],
                  "q10": d["sim_q10"], "q50": d["sim_q50"], "q90": d["sim_q90"],
                  "lo": lo_s, "hi": hi_s, "p_fail": d["sim_p_fail"]}).to_csv(art / "sim_predictions.csv", index=False)
    return {"rows": rows, "coverage": cov, "q_hat_mondrian": mc.q_hat, "n_per_bucket": mc.n_per_bucket}


def fmt_money(x):
    return f"${x / 1000:,.0f}k"


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--subset", default="FD004")
    ap.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
    a = ap.parse_args()
    cm = CostModel()
    out = [one_seed(a.subset, s, cm) for s in a.seeds]

    L = [f"# Phase 4 results: {a.subset}, seeds {a.seeds}", "",
         f"Costs: planned ${cm.c_planned:,.0f}, failure ${cm.c_failure:,.0f}, lead {cm.lead} cycles, "
         f"debounce k={K}, alpha={ALPHA}. Trigger tuned on CAL engines (failure rate <= 5%), "
         "scored once on SIM engines.", "",
         "## Table 2: 80% interval coverage on SIM windows, by true RUL (mean over seeds)", "",
         "| interval | all | RUL 0-30 | 30-60 | 60-90 | 90-125 | test (last window) | mean width |",
         "|---|---|---|---|---|---|---|---|"]
    for name in ("raw_q10_q90", "global", "mondrian"):
        c = [o["coverage"][name] for o in out]
        cols = ["all", "0-30", "30-60", "60-90", "90-125"]
        vals = [f"{np.mean([x[k] for x in c]):.2f}" for k in cols]
        t = f"{np.mean([x['test_last_window'] for x in c]):.2f}" if "test_last_window" in c[0] else "-"
        w = f"{np.mean([x['mean_width_sim'] for x in c]):.0f}" if "mean_width_sim" in c[0] else "-"
        L.append(f"| {name} | " + " | ".join(vals) + f" | {t} | {w} |")

    df = pd.DataFrame([r for o in out for r in o["rows"]])
    L += ["", "## Table 3: policy cost on SIM engines (mean ± std over seeds)", "",
          "| policy | cost / 1k cycles | failures | premature | saving vs fixed | seeds with CI > 0 |",
          "|---|---|---|---|---|---|"]
    df["policy_key"] = df["policy"].str.replace(r"fixed every \d+", "best fixed interval", regex=True)
    for name, g in df.groupby("policy_key", sort=False):
        L.append(f"| {name} | {fmt_money(g.cost_per_1k.mean())} ± {g.cost_per_1k.std(ddof=0) / 1000:,.0f}k "
                 f"| {100 * g.failure_rate.mean():.1f}% | {100 * g.premature_rate.mean():.1f}% "
                 f"| {100 * g.saving_vs_fixed.mean():.0f}% | {(g.ci_lo > 0).sum()}/{len(g)} |")
    L += ["", "## Per seed: model (Mondrian CQR lower) vs best fixed, 90% bootstrap CI", ""]
    for _, r in df[df.policy == "model: Mondrian CQR lower"].iterrows():
        L.append(f"- seed {r.seed}: theta={r.theta}, saving {100 * r.saving_vs_fixed:.0f}% "
                 f"(90% CI {100 * r.ci_lo:.0f}% to {100 * r.ci_hi:.0f}%)")
    fx = df[df.policy_key == "best fixed interval"].cost_per_1k.mean()
    md = df[df.policy == "model: Mondrian CQR lower"].cost_per_1k.mean()
    roi = annual_saving(fx, md, fleet_size=100, cycles_per_asset_per_year=1000)
    L += ["", f"**ROI example** (100 assets x 1,000 cycles/year, illustrative costs): fixed schedule "
          f"{fmt_money(roi['baseline_per_year'])}/yr vs model {fmt_money(roi['model_per_year'])}/yr "
          f"-> saves {fmt_money(roi['saving_per_year'])}/yr ({100 * roi['saving_pct']:.0f}%)."]

    Path("results").mkdir(exist_ok=True)
    Path(f"results/policy_{a.subset}.md").write_text("\n".join(L) + "\n")
    df.drop(columns="policy_key").to_csv(f"results/policy_{a.subset}.csv", index=False)
    print("\n".join(L))