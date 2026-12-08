"""Phase 4 figures for the README and the pitch.

  python scripts/plot_results.py --subset FD004 --seeds 0 1 2

Needs: artifacts/<subset>_s<seed>/{preds.npz, calibration.json, sim_predictions.csv}
       results/policy_<subset>.csv   (both written by evaluate_policy.py)
Writes 5 PNGs to results/figures/.
"""
import argparse
import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from borrowed_time.conformal import Calibrator, coverage_by_true_bucket  # noqa: E402
from borrowed_time.policy import CostModel, first_debounced_alert, model_policy, replay  # noqa: E402
from evaluate_policy import CAP, K, THETAS, per_engine  # noqa: E402

# Validated categorical order (blue, orange, aqua) + neutrals + reserved status red.
BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
GRAY, TEXT, TEXT2, GRID = "#b4b4b4", "#191919", "#666666", "#e6e6e6"
RED = "#d92d2e"

plt.rcParams.update({
    "figure.dpi": 150, "savefig.dpi": 150, "savefig.bbox": "tight",
    "font.size": 10, "axes.titlesize": 12, "axes.titleweight": "bold",
    "axes.edgecolor": GRAY, "axes.labelcolor": TEXT2, "xtick.color": TEXT2, "ytick.color": TEXT2,
    "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.8, "axes.axisbelow": True,
    "legend.frameon": False, "text.color": TEXT,
})


def money(x):
    return f"${x / 1000:,.0f}k"


# ------------------------------------------------------------------ 1. coverage
def fig_coverage(subset, seeds, out):
    buckets = ["0-30", "30-60", "60-90", "90-125"]
    series = {"raw q10–q90": [], "global CQR": [], "Mondrian CQR": []}
    for s in seeds:
        d = dict(np.load(ROOT / f"artifacts/{subset}_s{s}/preds.npz"))
        yc, ys = np.minimum(d["cal_rul"], CAP), np.minimum(d["sim_rul"], CAP)
        series["raw q10–q90"].append(coverage_by_true_bucket(d["sim_q10"], d["sim_q90"], ys))
        for name, mond in (("global CQR", False), ("Mondrian CQR", True)):
            c = Calibrator(0.2, mondrian=mond).fit(d["cal_q10"], d["cal_q50"], d["cal_q90"], yc)
            series[name].append(coverage_by_true_bucket(*c.interval(d["sim_q10"], d["sim_q50"], d["sim_q90"]), ys))

    fig, ax = plt.subplots(figsize=(8, 4.2))
    x, w = np.arange(len(buckets)), 0.26
    for i, (name, col) in enumerate(zip(series, (BLUE, ORANGE, AQUA))):
        vals = np.array([[c[b] for b in buckets] for c in series[name]])
        mu, sd = vals.mean(0), vals.std(0)
        bars = ax.bar(x + (i - 1) * w, mu, w - 0.03, color=col, label=name,
                      yerr=sd, error_kw={"ecolor": TEXT2, "elinewidth": 1, "capsize": 2})
        if name == "Mondrian CQR":
            for b, v, e in zip(bars, mu, sd):
                ax.text(b.get_x() + b.get_width() / 2, v + e + 0.02, f"{v:.0%}", ha="center", fontsize=8, color=TEXT)
    ax.axhline(0.8, color=TEXT, ls="--", lw=1)
    ax.text(2.5, 0.81, "promised 80%", ha="center", va="bottom", fontsize=8, color=TEXT2)
    ax.set_xticks(x, [f"{b} cycles left" for b in buckets])
    ax.set_ylim(0, 1.1)
    ax.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:.0%}"))
    ax.set_ylabel("share of windows inside the interval")
    ax.legend(loc="lower left", bbox_to_anchor=(0, 1.0), ncol=3, fontsize=9)
    ax.set_title("Is the 80% interval honest? Coverage on unseen engines, by true remaining life",
                 loc="left", pad=28)
    fig.text(0, -0.02, f"{subset}, held-out SIM engines, mean ± std over seeds {seeds}.", fontsize=8, color=TEXT2)
    fig.savefig(out / "1_coverage_by_bucket.png")
    plt.close(fig)


# ------------------------------------------------------------------ 2. policy cost
def fig_policy_cost(df, subset, seeds, out):
    df = df.copy()
    df["key"] = df["policy"].str.replace(r"fixed every \d+", "best fixed schedule", regex=True)
    order = ["best fixed schedule", "model: median (q50)", "model: raw q10",
             "model: global CQR lower", "model: Mondrian CQR lower"]
    g = df.groupby("key")
    mu, sd = g.cost_per_1k.mean(), g.cost_per_1k.std(ddof=0)
    fail = g.failure_rate.mean()
    labels = {"best fixed schedule": "Best fixed schedule", "model: median (q50)": "Model: alert on median",
              "model: raw q10": "Model: alert on raw q10", "model: global CQR lower": "Model: global CQR lower bound",
              "model: Mondrian CQR lower": "Model: Mondrian CQR lower bound"}

    fig, ax = plt.subplots(figsize=(8, 3.8))
    y = np.arange(len(order))[::-1]
    cols = [GRAY, GRAY, GRAY, GRAY, BLUE]
    ax.barh(y, [mu[k] for k in order], 0.6, color=cols, xerr=[sd[k] for k in order],
            error_kw={"ecolor": TEXT2, "elinewidth": 1, "capsize": 3})
    for yi, k in zip(y, order):
        ax.text(mu[k] + sd[k] + 3000, yi, f"{money(mu[k])}  ·  {fail[k]:.1%} failed",
                va="center", fontsize=8.5, color=TEXT)
    orc = mu["oracle"]
    ax.axvline(orc, color=TEXT, ls="--", lw=1)
    ax.text(orc - 2000, -0.62, f"perfect foresight {money(orc)}", ha="right", va="center", fontsize=8, color=TEXT2)
    ax.set_yticks(y, [labels[k] for k in order])
    ax.set_xlim(0, max(mu[k] + sd[k] for k in order) * 1.45)
    ax.xaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: money(v)))
    ax.set_xlabel("maintenance cost per 1,000 operating cycles (lower is better)")
    ax.grid(axis="y", visible=False)
    ax.set_title("Same model, different alert rule: what each policy costs", loc="left")
    ax.set_ylim(-0.9, len(order) - 0.5)
    fig.text(0, -0.09, f"{subset}, held-out SIM engines, mean ± std over seeds {seeds}. "
             f"Run to failure (off scale): {money(mu['run_to_failure'])}. Illustrative costs: "
             "$20k planned, $250k failure, 15-cycle lead.", fontsize=8, color=TEXT2)
    fig.savefig(out / "2_policy_cost.png")
    plt.close(fig)


# ------------------------------------------------------------------ 3. savings CI
def fig_savings(df, subset, out):
    m = df[df.policy.str.startswith("model:")].copy()
    m["signal"] = m.policy.str.replace("model: ", "")
    order = ["median (q50)", "raw q10", "global CQR lower", "Mondrian CQR lower"]
    rows = [(sig, r) for sig in order for _, r in m[m.signal == sig].sort_values("seed").iterrows()]

    fig, ax = plt.subplots(figsize=(8, 0.32 * len(rows) + 1.4))
    y = np.arange(len(rows))[::-1]
    for yi, (sig, r) in zip(y, rows):
        col = BLUE if sig == "Mondrian CQR lower" else TEXT2
        ax.plot([r.ci_lo, r.ci_hi], [yi, yi], color=col, lw=2, solid_capstyle="round")
        ax.plot(r.saving_vs_fixed, yi, "o", ms=8, color=col, mec="white", mew=1.5)
    ax.axvline(0, color=TEXT, lw=1)
    ax.axvline(0.25, color=TEXT2, ls="--", lw=1)
    ax.text(0.255, -0.55, "H1 target: 25%", ha="left", fontsize=8, color=TEXT2)
    ax.set_yticks(y, [f"{sig}  ·  seed {int(r.seed)}" for sig, r in rows])
    ax.set_ylim(-0.7, len(rows) - 0.1)
    ax.xaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:.0%}"))
    ax.set_xlabel("saving vs best fixed schedule (90% bootstrap CI, engines resampled)")
    ax.grid(axis="y", visible=False)
    ax.set_title("Is the saving real? A CI that stays right of 0 means yes", loc="left")
    fig.text(0, -0.02, f"{subset}, held-out SIM engines. Dot = point estimate.", fontsize=8, color=TEXT2)
    fig.savefig(out / "3_savings_ci.png")
    plt.close(fig)


# ------------------------------------------------------------------ 4. fan charts
def fig_fan(subset, seed, out, n=4):
    art = ROOT / f"artifacts/{subset}_s{seed}"
    cal = json.loads((art / "calibration.json").read_text())
    theta, k, lead = cal["theta"], cal["k"], cal["cost_model"]["lead"]
    df = pd.read_csv(art / "sim_predictions.csv")

    # rank engines by safety margin at maintenance; show the closest call + a spread of others
    info = []
    for u, g in df.groupby("unit"):
        g = g.sort_values("cycle")
        life = g.cycle.iloc[-1] + g.rul.iloc[-1]
        ta = first_debounced_alert(g.cycle.values, g.lo.values, theta, k)
        info.append((u, life, ta, life - (ta + lead)))
    info.sort(key=lambda t: t[3])
    pick = [info[0]] + [info[i] for i in np.linspace(1, len(info) - 1, n - 1).astype(int)]

    fig, axes = plt.subplots(2, 2, figsize=(10, 6.4), sharey=True)
    for ax, (u, life, ta, margin) in zip(axes.flat, pick):
        g = df[df.unit == u].sort_values("cycle")
        ax.fill_between(g.cycle, g.lo, g.hi, color=BLUE, alpha=0.18, lw=0, label="80% interval (Mondrian)")
        ax.plot(g.cycle, g.q50, color=BLUE, lw=2, label="predicted RUL (median)")
        ax.plot(g.cycle, np.minimum(g.rul, CAP), color=TEXT, lw=1.5, ls=":", label="true RUL (capped at 125)")
        ax.axhline(theta, color=ORANGE, lw=1.2, ls="--", label=f"alert trigger θ={theta}")
        ax.axvline(life, color=RED, lw=1.2, label="failure")
        if np.isfinite(ta):
            tm = ta + lead
            ax.axvline(ta, color=ORANGE, lw=1.2, label="alert raised")
            ax.axvspan(ta, tm, color=ORANGE, alpha=0.10, lw=0, label=f"lead time ({lead} cycles)")
            status = "FAILED before crew arrived" if tm >= life else f"maintained with {life - tm:.0f} cycles to spare"
        else:
            status = "never alerted: FAILED"
        ax.set_title(f"Engine {u}: {status}", loc="left", fontsize=10,
                     color=RED if "FAILED" in status else TEXT)
        ax.set_xlim(max(0, life - 160), life + 5)
        ax.set_ylim(0, 140)
        ax.set_xlabel("cycle")
    for ax in axes[:, 0]:
        ax.set_ylabel("remaining useful life (cycles)")
    h, lab = axes.flat[0].get_legend_handles_labels()
    fig.legend(h, lab, loc="lower center", ncol=4, fontsize=8, bbox_to_anchor=(0.5, -0.06))
    fig.suptitle(f"What the planner sees: four held-out engines ({subset}, seed {seed}); "
                 "top-left is the closest call", x=0.01, ha="left", fontweight="bold")
    fig.tight_layout()
    fig.savefig(out / f"4_fan_charts_seed{seed}.png")
    plt.close(fig)


# ------------------------------------------------------------------ 5. trigger tuning
def fig_trigger(subset, seed, out):
    art = ROOT / f"artifacts/{subset}_s{seed}"
    d = dict(np.load(art / "preds.npz"))
    cj = json.loads((art / "calibration.json").read_text())
    cal = Calibrator.from_dict(cj)
    cm = CostModel(**cj["cost_model"])
    curves = {}
    for part in ("cal", "sim"):
        lo = cal.interval(d[f"{part}_q10"], d[f"{part}_q50"], d[f"{part}_q90"])[0]
        eng = per_engine(d, part, lo)
        rs = [replay(*model_policy(eng, th, K, cm), cm) for th in THETAS]
        curves[part] = (np.array([r["cost_per_1k"] for r in rs]), np.array([r["failure_rate"] for r in rs]))

    fig, (a1, a2) = plt.subplots(2, 1, figsize=(8, 5.2), sharex=True, gridspec_kw={"height_ratios": [2, 1]})
    for part, col, name in (("cal", BLUE, "calibration engines (used to choose θ)"),
                            ("sim", ORANGE, "held-out engines (scored once)")):
        a1.plot(THETAS, curves[part][0], color=col, lw=2, label=name)
        a2.plot(THETAS, curves[part][1], color=col, lw=2)
    for a in (a1, a2):
        a.axvline(cj["theta"], color=TEXT, ls="--", lw=1)
    a1.set_ylim(0, 400_000)
    a1.text(cj["theta"] + 1, 390_000, f"chosen θ = {cj['theta']}", fontsize=8, va="top")
    a2.axhline(0.05, color=RED, lw=1, ls=":")
    a2.text(THETAS[-1], 0.055, "5% risk limit", ha="right", fontsize=8, color=RED)
    a1.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: money(v)))
    a2.yaxis.set_major_formatter(plt.FuncFormatter(lambda v, _: f"{v:.0%}"))
    a1.set_ylabel("cost / 1k cycles")
    a2.set_ylabel("engines failed")
    a2.set_xlabel("alert trigger θ: alert when the pessimistic RUL ≤ θ for 3 cycles in a row")
    a1.legend(loc="center", bbox_to_anchor=(0.55, 0.62))
    a1.set_title("Choosing when to alert: too low → failures, too high → wasted life", loc="left")
    fig.tight_layout()
    fig.savefig(out / f"5_trigger_tuning_seed{seed}.png")
    plt.close(fig)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--subset", default="FD004")
    ap.add_argument("--seeds", type=int, nargs="+", default=[0, 1, 2])
    ap.add_argument("--example-seed", type=int, default=0, help="seed used for figures 4 and 5")
    a = ap.parse_args()
    out = ROOT / "results/figures"
    out.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(ROOT / f"results/policy_{a.subset}.csv")
    fig_coverage(a.subset, a.seeds, out)
    fig_policy_cost(df, a.subset, a.seeds, out)
    fig_savings(df, a.subset, out)
    fig_fan(a.subset, a.example_seed, out)
    fig_trigger(a.subset, a.example_seed, out)
    for p in sorted(out.glob("*.png")):
        print("wrote", p.relative_to(ROOT))