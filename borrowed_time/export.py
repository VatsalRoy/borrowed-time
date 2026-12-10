"""Build the serving bundle: ONNX models + everything the service needs, no torch.

  python -m borrowed_time.export                  # from artifacts/crossfit_FD004
  python -m borrowed_time.export --src artifacts/crossfit_FD004 --out bundle

bundle/
  model_f<i>.onnx, preprocessor_f<i>.json   one pair per cross-fitted model
  calibration.json                          Mondrian q_hat, theta, k, cost model
  bundle.json                               window, cap, features, healthy baselines,
                                            drift reference bins, parity results
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import torch

from .data import Preprocessor, load_subset, make_windows
from .drift import ONBOARD_CYCLES, null_thresholds, reference_bins
from .model import RULNet

PARITY_TOL = 1e-4


def export_onnx(model: RULNet, n_features: int, window: int, path: Path) -> None:
    model.eval()
    dummy = torch.randn(2, window, n_features)
    torch.onnx.export(
        model, dummy, str(path), input_names=["x"], output_names=["q", "logit"],
        dynamic_axes={"x": {0: "batch"}, "q": {0: "batch"}, "logit": {0: "batch"}},
        opset_version=17, dynamo=False,      # legacy exporter; parity is tested below
    )


def onnx_parity(model: RULNet, path: Path, X: np.ndarray) -> dict:
    import onnxruntime as ort

    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    q_onnx, l_onnx = sess.run(None, {"x": X.astype(np.float32)})
    with torch.no_grad():
        q_t, l_t = model(torch.from_numpy(X.astype(np.float32)))
    err = max(np.abs(q_onnx - q_t.numpy()).max(), np.abs(l_onnx - l_t.numpy()).max())
    crossed = bool(((q_onnx[:, 0] > q_onnx[:, 1]) | (q_onnx[:, 1] > q_onnx[:, 2])).any())
    return {"max_abs_err": float(err), "quantiles_cross": crossed, "n": int(len(X))}


def healthy_baseline(pre: Preprocessor, train_df) -> list[float]:
    """Mean normalised value of each feature over the first 30 cycles of training engines."""
    early = train_df[train_df["cycle"] <= ONBOARD_CYCLES]
    return pre.transform(early)[pre.features].mean().round(6).tolist()


def build_bundle(models: list[tuple[RULNet, Preprocessor]], calibration: dict, out: Path,
                 subset: str, window: int, cap: int) -> dict:
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    train_df, test_df = load_subset(subset)
    folds, parity = [], []
    for i, (model, pre) in enumerate(models):
        path = out / f"model_f{i}.onnx"
        export_onnx(model, len(pre.features), window, path)
        pre.save(out / f"preprocessor_f{i}.json")
        X, *_ = make_windows(pre.transform(test_df), pre.features, window, cap)
        rng = np.random.default_rng(i)
        p = onnx_parity(model, path, X[rng.choice(len(X), min(2000, len(X)), replace=False)])
        if p["max_abs_err"] > PARITY_TOL or p["quantiles_cross"]:
            raise RuntimeError(f"ONNX parity failed for fold {i}: {p}")
        parity.append(p)
        folds.append({"onnx": path.name, "preprocessor": f"preprocessor_f{i}.json",
                      "healthy_baseline": healthy_baseline(pre, train_df)})

    # drift reference: training engines' first 30 cycles, normalised with fold 0
    pre0 = models[0][1]
    early = train_df[train_df["cycle"] <= ONBOARD_CYCLES]
    ref = pre0.transform(early)[pre0.features].to_numpy()
    bins = reference_bins(ref)
    meta = {"subset": subset, "window": window, "cap": cap, "features": pre0.features,
            "n_models": len(models), "folds": folds, "parity": parity,
            "drift_reference": bins, "drift_reference_rows": int(len(ref)),
            "drift_thresholds": null_thresholds(ref, early["unit"].to_numpy(), bins)}
    (out / "bundle.json").write_text(json.dumps(meta, indent=1))
    (out / "calibration.json").write_text(json.dumps(calibration, indent=1))
    return meta

def write_roi_data(sim_csv: Path, out: Path) -> None:
    """Out-of-fold predictions (cross-validated Mondrian lower bound) for the ROI simulator."""
    import pandas as pd

    df = pd.read_csv(sim_csv)
    np.savez_compressed(Path(out) / "roi_predictions.npz",
                        unit=df["unit"].to_numpy(np.int32), cycle=df["cycle"].to_numpy(np.int32),
                        rul=df["rul"].to_numpy(np.int32), lo=df["lo"].to_numpy(np.float32))

def load_crossfit(src: Path) -> tuple[list[tuple[RULNet, Preprocessor]], dict, dict]:
    src = Path(src)
    cfg = json.loads((src / "fold0/config.json").read_text())
    models = []
    for fd in sorted(p for p in src.glob("fold[0-9]*") if p.is_dir()):
        pre = Preprocessor.load(fd / "preprocessor.json")
        m = RULNet(len(pre.features), cfg["ch"], cfg["dropout"], cfg["norm"])
        m.load_state_dict(torch.load(fd / "model.pt", map_location="cpu"))
        models.append((m.eval(), pre))
    return models, json.loads((src / "calibration.json").read_text()), cfg


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="artifacts/crossfit_FD004")
    ap.add_argument("--out", default="bundle")
    a = ap.parse_args()
    models, cal, cfg = load_crossfit(Path(a.src))
    if Path(a.out).exists():
        shutil.rmtree(a.out)
    meta = build_bundle(models, cal, Path(a.out), cfg["subset"], cfg["window"], cfg["cap"])
    if (Path(a.src) / "sim_predictions.csv").exists():
        write_roi_data(Path(a.src) / "sim_predictions.csv", Path(a.out))    
    for i, p in enumerate(meta["parity"]):
        print(f"fold {i}: ONNX vs torch max error {p['max_abs_err']:.2e} on {p['n']} windows, "
              f"quantiles cross: {p['quantiles_cross']}")
    size = sum(f.stat().st_size for f in Path(a.out).iterdir()) / 1e6
    print(f"bundle written to {a.out}/ ({size:.1f} MB), theta={cal['theta']}, k={cal['k']}")