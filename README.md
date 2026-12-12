<p align="center">
  <a href="https://borrowed-time-psi.vercel.app"><img src="docs/readme/hero.svg" alt="Borrowed Time: forecast every machine’s final week. Predictive maintenance on NASA jet-engine data." width="100%"></a>
</p>

<p align="center">
  <a href="https://borrowed-time-psi.vercel.app"><img src="https://img.shields.io/badge/Live_demo-open_the_app-1282a2?style=for-the-badge&labelColor=0a1128" alt="Live demo"></a>
  <a href="https://vatsal-roy-29-borrowed-time.hf.space/docs"><img src="https://img.shields.io/badge/API-interactive_docs-034078?style=for-the-badge&labelColor=0a1128" alt="API docs"></a>
  <a href="docs/MODEL_CARD.md"><img src="https://img.shields.io/badge/Model_card-read-001f54?style=for-the-badge&labelColor=0a1128" alt="Model card"></a>
  <a href="https://github.com/VatsalRoy/borrowed-time/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/VatsalRoy/borrowed-time/ci.yml?style=for-the-badge&label=CI&labelColor=0a1128&color=1282a2" alt="CI"></a>
</p>

<p align="center"><img src="docs/readme/kpis.svg" alt="44% cheaper than the best fixed schedule · 1 of 249 engines broke down · 2.4% of parts replaced too early · 4.4 ms per reading" width="100%"></p>

## The problem

Fix a machine too late and you pay for a breakdown. Fix it too early and you throw away a good part.
The right moment lies in between, and it is different for every machine.

**Borrowed Time** estimates how many flights each engine has left, states how sure it is with an
honest 80% range, and books a crew in the cheapest week: after the wear shows, before the breakdown.
It is judged on **dollars**, not on accuracy alone.

<p align="center"><img src="docs/readme/policy.svg" alt="Cost per 1,000 flights on 249 unseen engines: wait until it breaks $1,016k, fixed schedule $164k, Borrowed Time $91k, perfect hindsight $82k" width="100%"></p>

## How it decides

| | Step | What happens |
|:-:|---|---|
| **1** | **Read a trend, not a blip** | The last 50 flights of every sensor, normalised within each of the six flight conditions. |
| **2** | **Estimate a range** | A small dilated 1D convolutional network outputs a low, middle and high estimate. Five cross-fitted models are averaged. |
| **3** | **Make the range honest** | Conformal calibration per stage of life (Mondrian) keeps "80%" true near the end of life, where decisions happen: 81% instead of 65%. |
| **4** | **Decide on cost** | Book a crew when even the pessimistic estimate is at most **25 flights, three readings in a row**: the lowest-cost trigger on held-out engines, kept 5 flights back from the cliff. |
| **5** | **Watch itself** | Each new machine's first 30 flights are compared with healthy training engines, per sensor. A broken sensor is caught and named. |

<p align="center"><img src="docs/readme/architecture.svg" alt="Architecture: sensors in, web API, five ONNX models, honest range, alert rule, screens; an event log and drift monitoring run alongside" width="100%"></p>

<p align="center"><img src="docs/readme/scorecard.svg" alt="Six claims and their measurements: cost, honest ranges, accuracy, breakdowns, speed, self-monitoring" width="100%"></p>

## Try it

| Screen | For | |
|---|---|---|
| [**Home**](https://borrowed-time-psi.vercel.app) | everyone | Age one engine with a slider and watch the alert fire in time. |
| [**Control room**](https://borrowed-time-psi.vercel.app/#/control) | maintenance planners | Run the **live NASA fleet** on the real models, or a simulated one. |
| [**Savings**](https://borrowed-time-psi.vercel.app/#/money) | plant managers, finance | Enter your own costs; the API re-runs the 249-engine replay. |
| [**Learn**](https://borrowed-time-psi.vercel.app/#/learn) | first-time visitors | The whole project in 10 short chapters with charts. |
| [**Proof**](https://borrowed-time-psi.vercel.app/#/trust) | engineers, hiring managers | Every claim with its evidence, a sensor you can break, the architecture. |

The free API server sleeps when idle; the first visit can take up to a minute to wake it.

## Run it yourself

<details>
<summary><b>API</b> · Python 3.13, FastAPI, ONNX Runtime</summary>

```bash
pip install -r requirements-serve.txt
python -m borrowed_time.demo --download data            # NASA test engines for the demo fleet
BT_BUNDLE=bundle BT_DEMO=1 BT_DEMO_DATA=data \
  uvicorn borrowed_time.api:create_app_from_env --factory --port 8000
# open http://localhost:8000/docs
```
Without `BT_READ_KEY` and `BT_WRITE_KEY` the API runs without keys, for local use only.
</details>

<details>
<summary><b>Frontend</b> · Node 22, React 19, Vite, Tailwind CSS, React Bits</summary>

```bash
cd frontend
npm install
cp .env.example .env.local        # VITE_API_URL + the READ key; leave empty for built-in demo data
npm run dev                       # http://localhost:5173
```
</details>

<details>
<summary><b>Reproduce the results</b> · training, cross-fitting, export, tests</summary>

```bash
pip install -r requirements-train.txt
python scripts/baselines.py --subset FD004 --seeds 0 1 2     # run to failure, best fixed schedule, perfect foresight
python scripts/crossfit.py                                    # 5-fold cross-fitting, calibration, trigger, replay
python -m borrowed_time.export                                # ONNX bundle for serving
python -m pytest -q                                           # 43 tests
```
Bring your own data: `python scripts/data_readiness.py your_file.csv` reports assets, lives, gaps,
missing values and whether failures and maintenance are recorded, before any modelling.
</details>

<details>
<summary><b>Repository layout</b></summary>

```
borrowed_time/        data, model, training, calibration, policy, ROI, service, API, demo fleet
scripts/              baselines, ablation, cross-fitting, policy replay, figures, API replay
tests/                43 tests: data, model, conformal, policy, cross-fitting, service, API
bundle/               the deployed models: 5 ONNX files, preprocessors, calibration (under 1 MB)
results/              tables and figures written by the scripts
docs/                 discovery, results, model card, customer pitch, README images
frontend/             the React app
deploy/               Hugging Face Space settings
.github/workflows/    CI (tests + frontend build) and API deployment
Dockerfile            serving image: FastAPI + ONNX Runtime, no PyTorch
```
</details>

<details>
<summary><b>Deployment</b></summary>

- **API:** Hugging Face Docker Space, deployed by [deploy-space.yml](.github/workflows/deploy-space.yml) after a smoke test whenever serving code changes on `main`.
- **Frontend:** Vercel, root directory `frontend`, with `VITE_API_URL` and `VITE_API_READ_KEY`. The read key is public by design: it can only read and step the demo fleet.
- **Quality gate:** [ci.yml](.github/workflows/ci.yml) runs the 43 tests and the frontend build on every pull request.
</details>

## Honest limits

- **Simulated data.** NASA C-MAPSS has regular sampling, no missing values, no maintenance log, and every engine runs to failure. Real plants have gaps, repairs and unfinished histories.
- **Illustrative prices.** $20k per planned repair and $250k per breakdown come from vendor-run downtime surveys. Your costs change the answer.
- **One weak spot.** With 60 to 90 flights left, the 80% range is right only about 65% of the time.
- **Not zero risk.** One engine in 249 still broke down. The risk limit and the crew lead time are the customer's levers.
- **The real proof is a pilot:** shadow mode on real machines, with a success measure agreed up front.

Full numbers and decisions: [docs/RESULTS.md](docs/RESULTS.md) · Discovery and cost model: [docs/DISCOVERY.md](docs/DISCOVERY.md)

## Built by

**Vatsal Roy** · AI/ML and Forward Deployed Engineer, New York ·
[Portfolio](https://vatsal-roy-portfolio.vercel.app/) ·
[LinkedIn](https://www.linkedin.com/in/vatsal-roy/) ·
[GitHub](https://github.com/VatsalRoy) ·
[vatsal.roy2429@gmail.com](mailto:vatsal.roy2429@gmail.com)

<sub>Data: NASA C-MAPSS turbofan degradation simulation (Saxena et al., 2008), NASA Prognostics Center of Excellence data repository.</sub>

<p align="center"><img src="docs/readme/wordmark.svg" alt="Borrowed Time" width="100%"></p>