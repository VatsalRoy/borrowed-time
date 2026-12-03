# Discovery: Borrowed Time

## Customer and decision
**Persona:** Maintenance planner at a plant with ~40 critical rotating assets.
**Decision:** Every Monday, which assets get a crew slot this week?
**Today:** Fixed schedules plus run-to-failure on anything "not critical enough".
The model exists to change that Monday decision, nothing else.

## Cost model (illustrative defaults; the customer's own numbers go in the ROI slider)
| Symbol | Meaning | Default | Why |
|---|---|---|---|
| C_p | Planned replacement (parts + labour) | $20,000 | Typical major-component swap |
| C_u | Unplanned failure (repair + lost production) | $250,000 | ~6 h stop × ~$39k/h (low end of Siemens 2024 survey, FMCG) + repair. At Fluke's $400k/h average it would be ~$2.4M, so $250k is conservative. |
| lead | Cycles from alert to first crew slot | 15 | Scheduling + parts lead time |

**One hour of downtime for my imaginary customer: ~$39,000.**
Sources are vendor-run industry surveys (Siemens, Fluke, ABB), not audited figures.

## Success metric
- **Primary:** cost per 1,000 operating cycles (renewal-reward rate) on held-out engines.
- **Also:** failures avoided, premature-replacement rate (>60 cycles left), alerts per asset-life.
- **Hard risk limit:** at most 5% of assets fail in service.

## Hypotheses (written before training)
- **H1:** A calibrated-RUL policy is ≥25% cheaper per 1,000 cycles than the best fixed schedule; 90% bootstrap CI excludes zero.
- **H2:** Small RMSE gains move cost far less than getting end-of-life predictions right.
- **H3:** One global conformal correction under-covers in the last 30 cycles; per-bucket (Mondrian) calibration fixes most of it.
- **H4:** An onboarding drift check flags a sensor offset of a few std without false alarms from normal ageing.

## Data reality check
C-MAPSS is simulated: regular sampling, no missing data, every engine runs to failure,
no maintenance log, no censoring. A real plant has all of those problems.
Claim: "the method and product work on the standard benchmark", not "this saves $X at your plant".