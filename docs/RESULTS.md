## Results (added Dec 8, 2026, after Phase 4b;

**Setup.** NASA C-MAPSS FD004 (simulated turbofans, 6 operating conditions, 2 fault modes).
5-fold engine-level cross-fitting: every one of the 249 training engines is predicted by a
model that never saw it. Calibration and alert trigger for each fold are fitted on the other
4 folds only. Costs are the illustrative defaults above ($20k planned, $250k failure,
15-cycle lead, debounce k=3, risk limit 5% failures).

### What the planner gets (all 249 engines, replayed)

| Policy | Cost / 1,000 cycles | Failures in service | Replaced early (>60 cycles left) | Saving vs best fixed (90% CI) |
|---|---|---|---|---|
| Run to failure | $1,016k | 249 / 249 | 0% | – |
| Best fixed schedule | $164k | 1 / 249 | 75.1% | – |
| **Borrowed Time** (Mondrian lower bound, robust trigger) | **$91k** | **1 / 249** | **2.4%** | **44% (42% to 46%)** |
| Perfect foresight (ceiling) | $82k | 0 / 249 | 0% | 50% |

Illustrative ROI: 100 assets × 1,000 cycles/year → about **$7.3M/year** saved versus the best
fixed schedule. The customer's own costs replace these defaults in the ROI slider.

### Hypotheses

- **H1 (value): SUPPORTED.** 44% cheaper than the best fixed schedule; the 90% bootstrap CI
  (42% to 46%, engines resampled) is well above the 25% target. The saving comes mostly from
  not throwing away good life: early replacements fall from 75% to 2.4%, with failures unchanged.
  On a single 37-engine split this was fragile (the CI included zero on 1 of 3 seeds in one
  run); cross-fitting over 249 engines made it stable.
- **H2 (accuracy ≠ value): SUPPORTED, with a nuance.** On a single split the *same model*
  cost between $87k and $112k depending only on which number the alert watched. Removing the
  failure-probability head improved capped RMSE (14.2 vs 14.6) but worsened the NASA score
  (4,731 vs 4,147), which punishes late predictions. Nuance: with 249 engines and a re-tuned
  trigger, the alert signals converge (median $87k vs Mondrian $91k, overlapping CIs). Once the
  threshold is tuned on enough data, the decision rule matters more than small accuracy gains.
- **H3 (calibration): SUPPORTED.** In the last 30 cycles of life, the raw 80% interval covered
  78%. One global conformal correction made it *worse* (65%), because it narrowed every interval
  to fix over-coverage on healthy engines. Mondrian (per-bucket) calibration kept it at **81%**.
  Still open: the 60–90-cycle bucket covers about 65% under every method.
- **H4 (drift): NOT YET TESTED.** Planned for the monitoring phase.

### Model accuracy (NASA test set, context only; protocols differ across papers)

| Model | RMSE raw | RMSE capped at 125 | NASA score |
|---|---|---|---|
| RULNet, single model | 24.5 ± 0.8 | – | – |
| **RULNet, 5-model ensemble** | **23.9** | **13.4** | **3,407** |
| Gradient boosting, 5-model ensemble | 25.7 | 13.5 | 4,262 |

### Decisions taken

- **Deploy** the 5-model ensemble, the Mondrian interval, and alert when the pessimistic bound is
  ≤ θ = 25 cycles for 3 readings in a row. The trigger is chosen at least 5 cycles away from the
  point where failures start (robust trigger).
- **Why the Mondrian bound and not the median**, even though both cost about the same: it is the
  only signal that comes with a testable promise ("80% means 80%, including near end of life"),
  and the rule is easy to explain: *alert when even the pessimistic estimate is below 25 cycles.*

### Limits (say these to the customer)

- Simulated data; one cycle = one flight. The real number comes from a pilot.
- No censoring and no maintenance log in C-MAPSS; a real plant has both.
- Dollar figures use illustrative costs; surveys behind them are vendor-run.
- One failure in 249 engines still happened; the risk limit and the lead time are the customer's
  levers.