"""Turn cost-per-1,000-cycles into a customer's annual saving."""


def annual_saving(cost_per_1k_baseline: float, cost_per_1k_model: float,
                  fleet_size: int = 100, cycles_per_asset_per_year: int = 1_000) -> dict:
    cycles = fleet_size * cycles_per_asset_per_year
    base = cost_per_1k_baseline * cycles / 1000
    model = cost_per_1k_model * cycles / 1000
    return {"baseline_per_year": float(base), "model_per_year": float(model),
            "saving_per_year": float(base - model),
            "saving_pct": float((base - model) / base) if base else 0.0}


# ---------------------------------------------------------------- interactive ROI (server side)
class RoiSimulator:
    """Re-runs the dollar replay on stored out-of-fold predictions (all 249 engines)
    for any costs / trigger the user picks. Numpy only."""

    def __init__(self, npz_path):
        import numpy as np

        d = np.load(npz_path)
        order = np.lexsort((d["cycle"], d["unit"]))
        unit, cyc, rul, lo = (d[k][order] for k in ("unit", "cycle", "rul", "lo"))
        splits = np.flatnonzero(np.diff(unit)) + 1
        self.engines = [(c, l) for c, l in zip(np.split(cyc, splits), np.split(lo, splits))]
        ends = np.r_[splits - 1, len(unit) - 1]
        self.lives = (cyc[ends] + rul[ends]).astype(float)

    def _maint(self, theta: float, k: int, lead: int):
        import numpy as np

        tm = np.full(len(self.engines), np.inf)
        for i, (c, lo) in enumerate(self.engines):
            run = np.convolve((lo <= theta).astype(int), np.ones(k, int), "full")[:len(lo)]
            hit = np.flatnonzero(run >= k)
            if len(hit):
                tm[i] = c[hit[0]] + lead
        return tm

    def run(self, c_planned=20_000.0, c_failure=250_000.0, lead=15, theta=25.0, k=3,
            fleet_size=100, cycles_per_year=1_000, curve=False) -> dict:
        import numpy as np

        from .policy import CostModel, best_fixed_interval, fixed_interval, oracle, replay, run_to_failure

        cm = CostModel(c_planned, c_failure, int(lead))
        L = self.lives
        interval = best_fixed_interval(L, cm)
        res = {"run_to_failure": replay(L, run_to_failure(L), cm),
               "best_fixed": replay(L, fixed_interval(L, interval), cm),
               "model": replay(L, self._maint(theta, k, lead), cm),
               "oracle": replay(L, oracle(L, cm), cm)}
        out = {name: {key: round(float(v), 4) for key, v in r.items() if not key.startswith("_")}
               for name, r in res.items()}
        out["best_fixed"]["interval"] = interval
        out["annual"] = {
            "vs_best_fixed": annual_saving(res["best_fixed"]["cost_per_1k"], res["model"]["cost_per_1k"],
                                           fleet_size, cycles_per_year),
            "vs_run_to_failure": annual_saving(res["run_to_failure"]["cost_per_1k"], res["model"]["cost_per_1k"],
                                               fleet_size, cycles_per_year)}
        out["inputs"] = {"c_planned": c_planned, "c_failure": c_failure, "lead": lead, "theta": theta, "k": k,
                         "fleet_size": fleet_size, "cycles_per_year": cycles_per_year, "n_engines": len(L)}
        if curve:
            th = np.arange(0, 126, 5)
            pts = [replay(L, self._maint(t, k, lead), cm) for t in th]
            out["theta_curve"] = [{"theta": int(t), "cost_per_1k": round(float(p["cost_per_1k"]), 1),
                                   "failure_rate": round(float(p["failure_rate"]), 4)} for t, p in zip(th, pts)]
        return out