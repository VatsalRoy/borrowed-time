# Phase 4 results: FD004, seeds [0, 1, 2]

Costs: planned $20,000, failure $250,000, lead 15 cycles, debounce k=3, alpha=0.2. Trigger tuned on CAL engines (failure rate <= 5%), scored once on SIM engines.

## Table 2: 80% interval coverage on SIM windows, by true RUL (mean over seeds)

| interval | all | RUL 0-30 | 30-60 | 60-90 | 90-125 | test (last window) | mean width |
|---|---|---|---|---|---|---|---|
| raw_q10_q90 | 0.79 | 0.62 | 0.75 | 0.63 | 0.87 | - | - |
| global | 0.80 | 0.66 | 0.77 | 0.63 | 0.87 | 0.73 | 24 |
| mondrian | 0.80 | 0.76 | 0.79 | 0.62 | 0.85 | 0.74 | 23 |

## Table 3: policy cost on SIM engines (mean ± std over seeds)

| policy | cost / 1k cycles | failures | premature | saving vs fixed | seeds with CI > 0 |
|---|---|---|---|---|---|
| run_to_failure | $1,011k ± 34k | 100.0% | 0.0% | -496% | 0/3 |
| best fixed interval | $172k ± 21k | 0.9% | 72.1% | 0% | 0/3 |
| oracle | $81k ± 3k | 0.0% | 0.0% | 52% | 3/3 |
| model: median (q50) | $112k ± 16k | 2.7% | 2.7% | 34% | 2/3 |
| model: raw q10 | $95k ± 9k | 0.9% | 2.7% | 44% | 2/3 |
| model: global CQR lower | $96k ± 17k | 0.9% | 2.7% | 43% | 2/3 |
| model: Mondrian CQR lower | $87k ± 4k | 0.0% | 2.7% | 49% | 3/3 |

## Per seed: model (Mondrian CQR lower) vs best fixed, 90% bootstrap CI

- seed 0: theta=26.0, saving 42% (90% CI 38% to 45%)
- seed 1: theta=12.0, saving 47% (90% CI 43% to 52%)
- seed 2: theta=24.0, saving 57% (90% CI 42% to 70%)

**ROI example** (100 assets x 1,000 cycles/year, illustrative costs): fixed schedule $17,224k/yr vs model $8,676k/yr -> saves $8,548k/yr (50%).
