# Phase 4b: 5-fold cross-fitting on FD004 (249 engines, all out-of-fold)

Calibration and trigger for each fold are fitted on the other 4 folds. Costs: $20,000 planned, $250,000 failure, lead 15, k=3, risk limit 5%.

## Accuracy (NASA test set, last window per engine)

| model | RMSE raw | RMSE capped | NASA score |
|---|---|---|---|
| single fold model | 24.5 ± 0.8 | - | - |
| **5-model ensemble** | 23.9 | 13.4 | 3,407 |
| GBM, 5-model ensemble | 25.7 | 13.5 | 4,262 |

## Coverage of the 80% interval on all OOF windows, by true RUL

| interval | all | 0-30 | 30-60 | 60-90 | 90-125 |
|---|---|---|---|---|---|
| raw q10 | 0.84 | 0.78 | 0.79 | 0.67 | 0.89 |
| global CQR | 0.80 | 0.65 | 0.75 | 0.66 | 0.86 |
| Mondrian CQR | 0.79 | 0.81 | 0.78 | 0.65 | 0.82 |

## Policy cost, all 249 engines (90% bootstrap CI vs best fixed schedule)

| policy | θ per fold | cost / 1k cycles | failures | premature | saving vs fixed (90% CI) |
|---|---|---|---|---|---|
| run to failure | - | $1,016k | 249/249 (100.0%) | 0.0% | -520% (-561% to -472%) |
| best fixed schedule | - | $164k | 1/249 (0.4%) | 75.1% | 0% (0% to 0%) |
| oracle | - | $82k | 0/249 (0.0%) | 0.0% | 50% (47% to 54%) |
| model: median (q50) | 33,33,33,33,33 | $87k | 0/249 (0.0%) | 2.0% | 47% (43% to 51%) |
| model: raw q10 | 25,25,23,25,25 | $92k | 1/249 (0.4%) | 2.4% | 44% (42% to 46%) |
| model: Mondrian edge | 26,25,23,26,25 | $91k | 1/249 (0.4%) | 2.4% | 44% (42% to 46%) |
| model: Mondrian robust (+5 margin) | 26,25,23,26,25 | $91k | 1/249 (0.4%) | 2.4% | 44% (42% to 46%) |

**Deployment trigger** (fitted on all OOF): θ = 25, Mondrian q̂ per bucket = [0.7, -0.6, 0.9, -2.4].
**ROI** (100 assets × 1,000 cycles/yr, illustrative costs): saves $7,255k/yr (44%) vs best fixed schedule.
