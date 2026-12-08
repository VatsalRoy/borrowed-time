"""Turn cost-per-1,000-cycles into a customer's annual saving."""


def annual_saving(cost_per_1k_baseline: float, cost_per_1k_model: float,
                  fleet_size: int = 100, cycles_per_asset_per_year: int = 1_000) -> dict:
    cycles = fleet_size * cycles_per_asset_per_year
    base = cost_per_1k_baseline * cycles / 1000
    model = cost_per_1k_model * cycles / 1000
    return {"baseline_per_year": base, "model_per_year": model,
            "saving_per_year": base - model,
            "saving_pct": (base - model) / base if base else 0.0}