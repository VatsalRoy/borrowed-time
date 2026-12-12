# Model card: Borrowed Time RUL ensemble

*Format after Mitchell et al., "Model Cards for Model Reporting" (2019). Every number here comes from
[results/crossfit_FD004.md](../results/crossfit_FD004.md), [results/ablation_FD004.md](../results/ablation_FD004.md)
and [docs/RESULTS.md](RESULTS.md).*

| | |
|---|---|
| **What it predicts** | Remaining useful life (RUL) of a turbofan engine, in flights (cycles), as an 80% range, plus the chance it fails within 30 flights |
| **What it decides** | Book a maintenance crew when the low end of the range is at most 25 flights on 3 readings in a row |
| **Deployed as** | 5 ONNX models averaged, behind a FastAPI service ([live docs](https://vatsal-roy-29-borrowed-time.hf.space/docs)) |
| **Trained on** | NASA C-MAPSS FD004, 249 simulated engines run to failure |
| **Version** | Bundle in [`bundle/`](../bundle), December 2026 |
| **Owner** | Vatsal Roy · vatsal.roy2429@gmail.com |

---

## 1. Model details

**Architecture: RULNet**, a small dilated 1D convolutional network, 26,180 parameters per model.

```
input   50 flights × 17 sensors, z-scored within each of 6 operating conditions
stem    Conv1d(17 → 32, kernel 5)
blocks  3 residual blocks, each two Conv1d(32 → 32, kernel 3) with dilation 1, 2, 4
        GroupNorm(8), GELU, dropout 0.2
pool    last time step ⊕ mean over the window → 64 values → Linear(64) → GELU
heads   range head:  median, median − softplus(a), median + softplus(b)
                     → low (q10) ≤ middle (q50) ≤ high (q90); they can never cross
        risk head:   log-odds of failing within 30 flights
```

**Training.** Loss = pinball (quantile) loss on q10, q50 and q90, plus 0.3 × binary cross-entropy on the
risk head. Target capped at 125 flights and scaled to 0–1. AdamW (learning rate 2e-3, weight decay 0.05),
one-cycle schedule, batch 256, up to 25 epochs, early stopping after 12 epochs without improvement,
Gaussian input noise 0.05. CPU only.

**Ensemble.** 5-fold engine-level cross-fitting: five models, each trained without one fifth of the
engines. In production the five predictions are averaged.

**Calibration.** Mondrian conformalised quantile regression (CQR). The 80% range is widened or narrowed
separately in four buckets of predicted life (0–30, 30–60, 60–90 and over 90 flights), using engines the
model did not train on. Corrections per bucket: +0.7, −0.6, +0.9 and −2.4 (scaled units).

**Export.** PyTorch → ONNX. Largest difference from PyTorch over 2,000 test windows per model: 0.0000086
(limit 0.0001); the three quantiles never cross. The serving image has no PyTorch and no pandas.

**Design choices that were tested** (FD004, 3 seeds each, single split):

| Choice | Result | Kept? |
|---|---|---|
| Window 50 vs 30 flights | capped RMSE 14.6 vs 16.3 | 50 |
| 32 vs 64 channels | same accuracy (14.6 vs 14.6), half the training time | 32 |
| Risk head on vs off | off: better capped RMSE (14.2 vs 14.6) but worse NASA score (4,731 vs 4,147) | on |
| GroupNorm vs BatchNorm vs none | GroupNorm best on FD001 | GroupNorm |

## 2. Intended use

**Primary user:** a maintenance planner deciding each week which machines get a crew slot.

**Intended use:**
- Rank a fleet by urgency and flag machines whose pessimistic estimate crosses the alert line.
- Give a range, not a single number, so the planner sees how sure the model is.
- Estimate the business case with the customer's own repair and breakdown costs.

**Out of scope:**
- **Real engines or other machines without retraining and a pilot.** The model has only seen NASA's simulation.
- **Safety-critical or airworthiness decisions.** This is a planning aid, not a certified system.
- **Replacing inspections.** An alert means "look at this machine soon", not "this part is broken".
- **Machines that have been repaired mid-life.** C-MAPSS has no maintenance history.

## 3. Data

**NASA C-MAPSS** (Commercial Modular Aero-Propulsion System Simulation), subset **FD004**: simulated
turbofans with 6 operating conditions and 2 fault modes. Each row is one flight: 3 operating settings and
21 sensors.

| | Engines | Use |
|---|---|---|
| FD004 training set | 249 | 5-fold cross-fitting: training, calibration, trigger tuning, policy replay |
| FD004 test set | 248 | accuracy on the official benchmark; demo fleet in the live API |

**Preparation:**
1. Split by engine, never by row, so no engine is in two folds.
2. Find the 6 operating conditions by clustering the 3 settings (k-means), then z-score each sensor within its condition.
3. Drop the 4 sensors that are constant in every condition, leaving 17.
4. Take windows of the last 50 flights, padding on the left for young engines.
5. Cap the target at 125 flights.

**Known gaps:** regular sampling, no missing values, every engine runs to failure, no censoring and no
maintenance log. Real plant data has all of these.

## 4. Evaluation

**Protocol.** 5-fold cross-fitting over all 249 training engines. Every engine is predicted by a model that
never saw it. For the engines in fold *f*, calibration and the alert trigger are fitted on the other four
folds only. Uncertainty comes from a bootstrap over engines (90% interval).

**Metrics:**
- **Cost per 1,000 flights** under a replay of the decision rule. This is the primary metric.
- Breakdowns in service, and the share of parts replaced with more than 60 flights left.
- Coverage of the 80% range, overall and by stage of life.
- RMSE (raw, and with the target capped at 125) and the NASA score, which punishes late estimates more than early ones.

## 5. Results

### Decision quality (all 249 engines, out of fold)
Costs: $20,000 per planned repair, $250,000 per breakdown, 15 flights for a crew to arrive.

| Policy | Cost / 1,000 flights | Breakdowns | Replaced early | Saving vs best fixed (90% CI) |
|---|---|---|---|---|
| Run to failure | $1,016k | 249 / 249 | 0% | – |
| Best fixed schedule | $164k | 1 / 249 | 75.1% | – |
| **Model, Mondrian low end, trigger 25** | **$91k** | **1 / 249** | **2.4%** | **44% (42% to 46%)** |
| Model, median, trigger 33 | $87k | 0 / 249 | 2.0% | 47% (43% to 51%) |
| Perfect foresight | $82k | 0 / 249 | 0% | 50% |

The deployed rule watches the Mondrian low end rather than the median, which was slightly cheaper.
The reason: only the low end comes with a promise that can be tested ("80% means 80%, including near end
of life"), and the rule is easy to explain to a planner.

### Accuracy (NASA FD004 test set, last window per engine)

| Model | RMSE raw | RMSE capped | NASA score |
|---|---|---|---|
| RULNet, single fold model | 24.5 ± 0.8 | – | – |
| **RULNet, 5-model ensemble** | **23.9** | **13.4** | **3,407** |
| Gradient boosting, 5-model ensemble | 25.7 | 13.5 | 4,262 |

A single RULNet did **not** beat gradient boosting on capped RMSE (14.6 vs 14.0, single split, 3 seeds).
The ensemble ties it on capped RMSE and is clearly better on the NASA score.

### Calibration of the 80% range (out of fold, by true flights left)

| Method | All | 0–30 | 30–60 | 60–90 | 90–125 |
|---|---|---|---|---|---|
| Raw q10–q90 | 84% | 78% | 79% | 67% | 89% |
| One global correction | 80% | **65%** | 75% | 66% | 86% |
| **Mondrian (deployed)** | 79% | **81%** | 78% | **65%** | 82% |

A single global correction looks right overall (80%) but fails exactly where decisions are made (65% in
the last 30 flights). Mondrian fixes the last 30 flights. **The 60–90 bucket stays at about 65% under every method.**

On the 248 NASA test engines, the deployed 5-model average covered 79% overall and 85% in the last 30 flights.

### Service

4.4 ms median, 5.7 ms 95th percentile and 8.5 ms 99th percentile per reading; 216 requests a second;
172 MB of memory. Measured on a laptop with one server process. In a replay of 20 unseen test engines, it
alerted on exactly the 5 engines with 40 or fewer flights left, 24 to 39 flights before failure, with
0 false alarms on the other 15.

## 6. Monitoring after launch

- **Drift check:** for each new machine, its first 30 flights (healthy by construction) are compared with
  the training engines' first 30 flights, per sensor, using the population stability index (PSI).
- **Alarm levels are measured, not taken from a textbook.** The usual 0.1 / 0.25 PSI rule raised false
  alarms on healthy data, because rows arrive in correlated blocks. Each sensor's level is the 99th
  percentile PSI over 300 simulated healthy 20-engine fleets (never below 0.25), scaled for fleet size.
- **Tested:** a 1-standard-deviation offset on any of 5 sensors was caught and the right sensor named
  5 times out of 5. False alarms on healthy fleets: 5% with 20 engines, 0% with 50.
- **A verdict needs** at least 10 machines and 150 onboarding readings.
- **Metrics** at `/metrics` (Prometheus format): worst onboarding PSI (`bt_drift_worst_psi`), rolling
  coverage of the 80% range (`bt_interval_coverage`) and rolling mean absolute error in flights
  (`bt_rolling_mae_cycles`), both scored when a machine's real outcome is recorded; plus readings, alerts,
  rejected requests, latency and machines by status.
- **Suggested retraining triggers** for whoever runs the monitoring: the drift alarm stays on for
  10 minutes, coverage falls below 70%, or the rolling error rises 25% above its value at launch.
  These rules are not wired to an alerting server in the public demo.

## 7. Limitations and risks

| Risk | What it means | Mitigation |
|---|---|---|
| Simulated data | Real failure physics, sensor noise and duty cycles differ | Data-readiness report, shadow-mode pilot |
| No censoring or maintenance log | A real fleet's history is cut short by repairs, which would bias a model trained naively | Join readings to work orders; use survival-aware targets in a real deployment |
| Weak 60–90 bucket | Ranges are too narrow there (65% vs 80%) | Alerts fire far below this bucket; flagged on the Proof page |
| One breakdown in 249 | The policy lowers risk but does not remove it | Risk limit and crew lead time are the customer's settings |
| Illustrative prices | The 44% depends on the cost ratio | The Savings screen and `POST /v1/roi` re-run the replay with the customer's own costs |
| Sensor faults | A miscalibrated sensor can move the estimate | Drift check per sensor, with the sensor named |
| Shared public demo | The read key in the website can step the demo fleet | The demo fleet is separate from real data; the write key is never public |

## 8. Ethical considerations

No personal data is used. The main harm would be **over-trust**: treating a simulated benchmark result as
a guarantee for real machines. The app and this card state the limits next to every headline number, and
the recommended next step is a pilot in shadow mode, where alerts are logged but not acted on.

## 9. Reproduce

```bash
pip install -r requirements-train.txt
python scripts/crossfit.py           # trains the 5 fold models, calibrates, tunes the trigger, replays costs
python -m borrowed_time.export       # writes bundle/ (ONNX + calibration) and checks parity with PyTorch
python -m pytest -q                  # 43 tests
```

## 10. References

- A. Saxena, K. Goebel, D. Simon, N. Eklund. "Damage Propagation Modeling for Aircraft Engine
  Run-to-Failure Simulation." International Conference on Prognostics and Health Management, 2008.
- Y. Romano, E. Patterson, E. Candès. "Conformalized Quantile Regression." NeurIPS 2019.
- M. Mitchell et al. "Model Cards for Model Reporting." FAT* 2019.