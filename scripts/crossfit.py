"""Phase 4b: 5-fold engine-level cross-fitting + robust trigger.

  python scripts/crossfit.py --stage train      # ~5 models; resumes if interrupted
  python scripts/crossfit.py --stage evaluate   # ~1-2 min
  python scripts/crossfit.py                    # both

Why: with one split only ~37 engines are replayed, so one unlucky failure swings
the result. Here every engine is predicted by a model that never saw it
(out-of-fold, OOF), and calibration + trigger for engines in fold f are fitted
only on the OTHER folds. All 249 FD004 engines are replayed honestly.

Outputs (artifacts/crossfit_<subset>/):
  fold<f>/model.pt, fold<f>/preprocessor.json   5 models (ensemble for serving)
  oof.npz            OOF window predictions for all training engines
  test_preds.npz     each fold model's prediction on the NASA test set
  calibration.json   Mondrian + robust trigger fitted on ALL OOF (for deployment)
  sim_predictions.csv  OOF predictions + intervals (for the dashboard)
and results/crossfit_<subset>.md / .csv
"""
import argparse
import json
import sys
import time
from dataclasses import asdict
from pathlib import Path

import numpy as np
import pandas as pd
import torch

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from borrowed_time.conformal import Calibrator, coverage_by_true_bucket, save_calibration  # noqa: E402
from borrowed_time.data import N_CONDITIONS, Preprocessor, download, load_subset, make_windows  # noqa: E402
from borrowed_time.gbm import fit_gbm, predict_gbm  # noqa: E402
from borrowed_time.metrics import nasa_score, rmse  # noqa: E402
from borrowed_time.model import RULNet  # noqa: E402
from borrowed_time.policy import (  # noqa: E402
    CostModel, best_fixed_interval, bootstrap_saving, first_debounced_alert, fixed_interval, oracle,
    replay, run_to_failure,
)
from borrowed_time.roi import annual_saving  # noqa: E402
from borrowed_time.train import Config, fit, predict, set_seed  # noqa: E402

N_FOLDS, ALPHA, K, MAX_FAIL = 5, 0.2, 3, 0.05
THETAS = np.arange(0, 126)


def fold_units(units, n_folds=N_FOLDS, seed=0):
    perm = np.random.default_rng(seed).permutation(np.sort(units))
    return [np.sort(f) for f in np.array_split(perm, n_folds)]


# ================================================================== training
def train_all(cfg: Config, out: Path):
    download()
    tr, te = load_subset(cfg.subset)
    folds = fold_units(tr["unit"].unique(), seed=cfg.seed)
    (out / "folds.json").write_text(json.dumps([f.tolist() for f in folds]))
    for f, held in enumerate(folds):
        fd = out / f"fold{f}"
        if (fd / "preds.npz").exists():
            print(f"fold {f}: already trained, skipping")
            continue
        rest = np.setdiff1d(tr["unit"].unique(), held)
        rng = np.random.default_rng(cfg.seed + f)
        val = np.sort(rng.choice(rest, size=max(1, len(rest) // 10), replace=False))
        trn = np.setdiff1d(rest, val)

        set_seed(cfg.seed + f)
        pre = Preprocessor(N_CONDITIONS[cfg.subset]).fit(tr[tr["unit"].isin(trn)], seed=cfg.seed)
        trn_n, te_n = pre.transform(tr), pre.transform(te)
        Xtr, ytr, *_ = make_windows(trn_n, pre.features, cfg.window, cfg.cap, units=trn)
        Xva, yva, *_ = make_windows(trn_n, pre.features, cfg.window, cfg.cap, units=val)
        Xho, yho, _, uho, cho = make_windows(trn_n, pre.features, cfg.window, cfg.cap, units=held)
        Xte, yte, *_ = make_windows(te_n, pre.features, cfg.window, cfg.cap, last_only=True)

        print(f"fold {f}: train {len(trn)} engines, val {len(val)}, held-out {len(held)}")
        t0 = time.time()
        model, hist = fit(RULNet(len(pre.features), cfg.ch, cfg.dropout, cfg.norm), Xtr, ytr, Xva, yva, cfg)
        gbm = fit_gbm(Xtr, np.minimum(ytr, cfg.cap), seed=cfg.seed)
        ph, pt = predict(model, Xho, cfg.cap), predict(model, Xte, cfg.cap)

        fd.mkdir(parents=True, exist_ok=True)
        torch.save(model.state_dict(), fd / "model.pt")
        pre.save(fd / "preprocessor.json")
        (fd / "config.json").write_text(json.dumps(asdict(cfg), indent=1))
        np.savez_compressed(
            fd / "preds.npz", unit=uho, cycle=cho, rul=yho, gbm=predict_gbm(gbm, Xho),
            test_rul=yte, test_gbm=predict_gbm(gbm, Xte),
            **{k: v for k, v in ph.items()}, **{f"test_{k}": v for k, v in pt.items()})
        print(f"fold {f}: done in {time.time() - t0:.0f}s, {len(hist)} epochs")

    parts = [dict(np.load(out / f"fold{f}/preds.npz")) for f in range(N_FOLDS)]
    keys = ["unit", "cycle", "rul", "q10", "q50", "q90", "p_fail", "gbm"]
    oof = {k: np.concatenate([p[k] for p in parts]) for k in keys}
    oof["fold"] = np.concatenate([np.full(len(p["unit"]), f) for f, p in enumerate(parts)])
    np.savez_compressed(out / "oof.npz", **oof)
    np.savez_compressed(out / "test_preds.npz", rul=parts[0]["test_rul"],
                        **{f"{k}_f{f}": p[f"test_{k}"] for f, p in enumerate(parts)
                           for k in ("q10", "q50", "q90", "gbm")})


# ================================================================== policy helpers
def engines(d, mask, lower):
    """{unit: (cycles, lower, life)} for windows in mask."""
    out = {}
    u_all, c_all, r_all = d["unit"][mask], d["cycle"][mask], d["rul"][mask]
    lo_all = lower[mask]
    for u in np.unique(u_all):
        m = u_all == u
        o = np.argsort(c_all[m])
        cyc = c_all[m][o]
        out[int(u)] = (cyc, lo_all[m][o], float(cyc[-1] + r_all[m][o][-1]))
    return out


def maint_cycles(eng, theta, lead):
    keys = sorted(eng)
    lives = np.array([eng[u][2] for u in keys])
    tm = np.array([first_debounced_alert(eng[u][0], eng[u][1], theta, K) + lead for u in keys])
    return lives, tm


def cost_curve(eng, cm):
    rs = [replay(*maint_cycles(eng, th, cm.lead), cm) for th in THETAS]
    return np.array([r["cost_per_1k"] for r in rs]), np.array([r["failure_rate"] for r in rs])


def pick_theta(cost, fail, margin=0):
    """Edge: cheapest theta within the risk limit.
    Robust (margin m): cheapest theta whose whole neighbourhood [theta-m, theta]
    also stays within the risk limit, i.e. at least m cycles away from the cliff."""
    ok = fail <= MAX_FAIL
    if margin:
        ok = np.array([ok[max(0, i - margin):i + 1].all() and i >= margin for i in range(len(ok))])
    cand = np.where(ok)[0]
    return int(THETAS[cand[np.argmin(cost[cand])]]) if len(cand) else int(THETAS[-1])


# ================================================================== evaluation
def evaluate(cfg: Config, out: Path, margin: int):
    cm = CostModel()
    d = dict(np.load(out / "oof.npz"))
    cap = cfg.cap
    y = np.minimum(d["rul"], cap)
    tr, _ = load_subset(cfg.subset)
    lives_all = tr.groupby("unit")["cycle"].max()

    # cross-validated calibration + trigger: fit on other folds, apply to fold f
    lo = {n: np.zeros_like(y) for n in ("raw q10", "global CQR", "Mondrian CQR")}
    hi = {n: np.zeros_like(y) for n in lo}
    maint = {n: {} for n in ("median (q50)", "raw q10", "Mondrian edge", f"Mondrian robust (+{margin} margin)")}
    fixed_tm, thetas = {}, {n: [] for n in maint}
    for f in range(N_FOLDS):
        te, fi = d["fold"] == f, d["fold"] != f
        lo["raw q10"][te], hi["raw q10"][te] = d["q10"][te], d["q90"][te]
        for name, mond in (("global CQR", False), ("Mondrian CQR", True)):
            c = Calibrator(ALPHA, mondrian=mond).fit(d["q10"][fi], d["q50"][fi], d["q90"][fi], y[fi])
            lo[name][te], hi[name][te] = c.interval(d["q10"][te], d["q50"][te], d["q90"][te])
            if mond:  # bound on the fitting folds, full-length array so masks line up
                lo_fit = np.zeros_like(y)
                lo_fit[fi] = c.interval(d["q10"][fi], d["q50"][fi], d["q90"][fi])[0]

        signals = {"median (q50)": (d["q50"], d["q50"]), "raw q10": (d["q10"], d["q10"]),
                   "Mondrian edge": (lo_fit, lo["Mondrian CQR"]),
                   f"Mondrian robust (+{margin} margin)": (lo_fit, lo["Mondrian CQR"])}
        for name, (sig_fit, sig_apply) in signals.items():
            cost, fail = cost_curve(engines(d, fi, sig_fit), cm)
            th = pick_theta(cost, fail, margin if "robust" in name else 0)
            thetas[name].append(th)
            eng = engines(d, te, sig_apply)
            for u, (cyc, l, life) in eng.items():
                maint[name][u] = (life, first_debounced_alert(cyc, l, th, K) + cm.lead)
        other_units = np.unique(d["unit"][fi])
        interval = best_fixed_interval(lives_all.loc[other_units].to_numpy(), cm)
        for u in np.unique(d["unit"][te]):
            fixed_tm[int(u)] = (float(lives_all.loc[u]), float(interval))

    units = sorted(fixed_tm)
    lives = np.array([fixed_tm[u][0] for u in units])
    res = {"run to failure": replay(lives, run_to_failure(lives), cm),
           "best fixed schedule": replay(lives, np.array([fixed_tm[u][1] for u in units]), cm),
           "oracle": replay(lives, oracle(lives, cm), cm)}
    for name, mt in maint.items():
        res[f"model: {name}"] = replay(lives, np.array([mt[u][1] for u in units]), cm)
    base = res["best fixed schedule"]
    rows = []
    for name, r in res.items():
        p, a, b = bootstrap_saving(base, r, n_boot=5000)
        rows.append({"policy": name, "theta_per_fold": thetas.get(name.replace("model: ", "")),
                     "cost_per_1k": r["cost_per_1k"], "failures": int(round(r["failure_rate"] * r["n"])),
                     "failure_rate": r["failure_rate"], "premature_rate": r["premature_rate"],
                     "mean_wasted": r["mean_wasted"], "saving_vs_fixed": p, "ci_lo": a, "ci_hi": b, "n": r["n"]})
    df = pd.DataFrame(rows)

    # accuracy on the NASA test set: single fold models vs 5-model ensemble vs GBM
    t = dict(np.load(out / "test_preds.npz"))
    yt = t["rul"]
    single = [rmse(t[f"q50_f{f}"], yt) for f in range(N_FOLDS)]
    ens = np.mean([t[f"q50_f{f}"] for f in range(N_FOLDS)], 0)
    gbm_ens = np.mean([t[f"gbm_f{f}"] for f in range(N_FOLDS)], 0)
    acc = {"single_rmse_raw_mean": float(np.mean(single)), "single_rmse_raw_std": float(np.std(single)),
           "ensemble_rmse_raw": rmse(ens, yt), "ensemble_rmse_capped": rmse(ens, np.minimum(yt, cap)),
           "ensemble_nasa": nasa_score(ens, yt),
           "gbm_ensemble_rmse_raw": rmse(gbm_ens, yt), "gbm_ensemble_rmse_capped": rmse(gbm_ens, np.minimum(yt, cap)),
           "gbm_ensemble_nasa": nasa_score(gbm_ens, yt),
           "oof_rmse_capped_all_windows": rmse(d["q50"], y), "oof_gbm_rmse_capped_all_windows": rmse(d["gbm"], y)}

    # deployment calibration: fitted on ALL OOF windows (no evaluation done with it)
    cal_all = Calibrator(ALPHA, mondrian=True).fit(d["q10"], d["q50"], d["q90"], y)
    lo_all, hi_all = cal_all.interval(d["q10"], d["q50"], d["q90"])
    cost, fail = cost_curve(engines(d, np.ones_like(y, bool), lo_all), cm)
    theta_deploy = pick_theta(cost, fail, margin)
    save_calibration(out / "calibration.json", cal_all, {
        "theta": theta_deploy, "theta_margin": margin, "k": K, "cap": cap, "cost_model": cm.to_dict(),
        "n_folds": N_FOLDS, "window": cfg.window})
    pd.DataFrame({"unit": d["unit"], "cycle": d["cycle"], "rul": d["rul"], "fold": d["fold"],
                  "q10": d["q10"], "q50": d["q50"], "q90": d["q90"], "lo": lo["Mondrian CQR"],
                  "hi": hi["Mondrian CQR"], "p_fail": d["p_fail"]}).to_csv(out / "sim_predictions.csv", index=False)

    # ---------------------------------------------------------------- report
    money = lambda x: f"${x / 1000:,.0f}k"  # noqa: E731
    L = [f"# Phase 4b: 5-fold cross-fitting on {cfg.subset} ({len(units)} engines, all out-of-fold)", "",
         f"Calibration and trigger for each fold are fitted on the other 4 folds. Costs: ${cm.c_planned:,.0f} "
         f"planned, ${cm.c_failure:,.0f} failure, lead {cm.lead}, k={K}, risk limit {MAX_FAIL:.0%}.", "",
         "## Accuracy (NASA test set, last window per engine)", "",
         "| model | RMSE raw | RMSE capped | NASA score |", "|---|---|---|---|",
         f"| single fold model | {acc['single_rmse_raw_mean']:.1f} ± {acc['single_rmse_raw_std']:.1f} | - | - |",
         f"| **5-model ensemble** | {acc['ensemble_rmse_raw']:.1f} | {acc['ensemble_rmse_capped']:.1f} "
         f"| {acc['ensemble_nasa']:,.0f} |",
         f"| GBM, 5-model ensemble | {acc['gbm_ensemble_rmse_raw']:.1f} | {acc['gbm_ensemble_rmse_capped']:.1f} "
         f"| {acc['gbm_ensemble_nasa']:,.0f} |", "",
         "## Coverage of the 80% interval on all OOF windows, by true RUL", "",
         "| interval | all | 0-30 | 30-60 | 60-90 | 90-125 |", "|---|---|---|---|---|---|"]
    for name in lo:
        c = coverage_by_true_bucket(lo[name], hi[name], y)
        L.append(f"| {name} | " + " | ".join(f"{c[k]:.2f}" for k in ("all", "0-30", "30-60", "60-90", "90-125")) + " |")
    L += ["", f"## Policy cost, all {len(units)} engines (90% bootstrap CI vs best fixed schedule)", "",
          "| policy | θ per fold | cost / 1k cycles | failures | premature | saving vs fixed (90% CI) |",
          "|---|---|---|---|---|---|"]
    for _, r in df.iterrows():
        th = "-" if r.theta_per_fold is None else ",".join(map(str, r.theta_per_fold))
        L.append(f"| {r.policy} | {th} | {money(r.cost_per_1k)} | {r.failures}/{r.n} ({r.failure_rate:.1%}) "
                 f"| {r.premature_rate:.1%} | {r.saving_vs_fixed:.0%} ({r.ci_lo:.0%} to {r.ci_hi:.0%}) |")
    best = df[df.policy == f"model: Mondrian robust (+{margin} margin)"].iloc[0]
    roi = annual_saving(base["cost_per_1k"], best.cost_per_1k)
    L += ["", f"**Deployment trigger** (fitted on all OOF): θ = {theta_deploy}, Mondrian q̂ per bucket = "
          f"{[round(q, 1) for q in cal_all.q_hat]}.",
          f"**ROI** (100 assets × 1,000 cycles/yr, illustrative costs): saves {money(roi['saving_per_year'])}/yr "
          f"({roi['saving_pct']:.0%}) vs best fixed schedule."]
    Path(ROOT / "results").mkdir(exist_ok=True)
    (ROOT / f"results/crossfit_{cfg.subset}.md").write_text("\n".join(L) + "\n")
    df.to_csv(ROOT / f"results/crossfit_{cfg.subset}.csv", index=False)
    (out / "crossfit_metrics.json").write_text(json.dumps(acc, indent=1))
    print("\n".join(L))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--subset", default="FD004")
    ap.add_argument("--stage", choices=["train", "evaluate", "all"], default="all")
    ap.add_argument("--margin", type=int, default=5, help="robust trigger: cycles kept away from the cliff")
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    cfg = Config(subset=a.subset, seed=a.seed)
    out = ROOT / f"artifacts/crossfit_{a.subset}"
    out.mkdir(parents=True, exist_ok=True)
    if a.stage in ("train", "all"):
        train_all(cfg, out)
    if a.stage in ("evaluate", "all"):
        evaluate(cfg, out, a.margin)