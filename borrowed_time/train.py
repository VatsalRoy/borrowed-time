"""Train RULNet on one subset/seed, evaluate, and save artifacts.

  python -m borrowed_time.train --subset FD001 --seed 0 --epochs 10
  python -m borrowed_time.train --subset FD004 --seed 0

Artifacts in artifacts/<subset>_s<seed>/:
  model.pt, preprocessor.json, config.json, metrics.json,
  preds.npz  (per-window q10/q50/q90/p_fail for val, cal, sim, test -> Phase 4)
"""
from __future__ import annotations

import argparse
import copy
import json
import time
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np
import torch

from .data import N_CONDITIONS, Preprocessor, download, load_subset, make_windows, split_units
from .gbm import fit_gbm, predict_gbm
from .metrics import mae, nasa_score, rmse
from .model import RULNet, n_params, rul_loss


@dataclass
class Config:
    subset: str = "FD004"
    seed: int = 0
    window: int = 50          # 50 beat 30 on FD001 and FD004
    cap: int = 125
    horizon: int = 30          # P(fail within `horizon` cycles) head
    ch: int = 32              # 32 beat 64: less overfitting on ~150 engines
    dropout: float = 0.2
    norm: str = "group"        # "group" | "batch" | "none"
    epochs: int = 25
    batch: int = 256
    lr: float = 2e-3
    weight_decay: float = 0.05
    noise: float = 0.05        # Gaussian input noise (augmentation)
    bce_weight: float = 0.3
    patience: int = 12
    device: str = "cpu"
    out: str = "artifacts"     # artifacts go to <out>/<subset>_s<seed>/


def set_seed(seed: int) -> None:
    np.random.seed(seed)
    torch.manual_seed(seed)


@torch.no_grad()
def predict(model: RULNet, X: np.ndarray, cap: int, device="cpu", batch: int = 2048) -> dict:
    """Returns q10/q50/q90 in CYCLES and p_fail, each (N,)."""
    model.eval()
    qs, ps = [], []
    for i in range(0, len(X), batch):
        q, logit = model(torch.from_numpy(X[i:i + batch]).to(device))
        qs.append(q.cpu().numpy()); ps.append(torch.sigmoid(logit).cpu().numpy())
    q = np.clip(np.concatenate(qs) * cap, 0, None)
    return {"q10": q[:, 0], "q50": q[:, 1], "q90": q[:, 2], "p_fail": np.concatenate(ps)}


def fit(model: RULNet, Xtr, ytr, Xva, yva, cfg: Config, log=print) -> tuple[RULNet, list]:
    """ytr / yva are RAW RUL in cycles; capping and scaling happen here."""
    dev = cfg.device
    model.to(dev)
    def tensors(X, y):
        return (torch.from_numpy(X).to(dev),
                torch.from_numpy(np.minimum(y, cfg.cap) / cfg.cap).float().to(dev),
                torch.from_numpy((y <= cfg.horizon).astype(np.float32)).to(dev))
    Xt, yt, ft = tensors(Xtr, ytr)
    Xv, yv, fv = tensors(Xva, yva)

    opt = torch.optim.AdamW(model.parameters(), lr=cfg.lr, weight_decay=cfg.weight_decay)
    steps = (len(Xt) + cfg.batch - 1) // cfg.batch
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=cfg.lr, total_steps=cfg.epochs * steps)
    g = torch.Generator(device="cpu").manual_seed(cfg.seed)

    best, best_state, bad, hist = float("inf"), None, 0, []
    for ep in range(cfg.epochs):
        model.train()
        t0, tot = time.time(), 0.0
        perm = torch.randperm(len(Xt), generator=g).to(dev)
        for i in range(steps):
            idx = perm[i * cfg.batch:(i + 1) * cfg.batch]
            xb = Xt[idx] + cfg.noise * torch.randn_like(Xt[idx])
            q, logit = model(xb)
            loss = rul_loss(q, logit, yt[idx], ft[idx], cfg.bce_weight)
            opt.zero_grad(); loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step(); sched.step()
            tot += loss.item() * len(idx)
        model.eval()
        with torch.no_grad():
            vl = sum(rul_loss(*model(Xv[i:i + 4096]), yv[i:i + 4096], fv[i:i + 4096], cfg.bce_weight).item()
                     * len(Xv[i:i + 4096]) for i in range(0, len(Xv), 4096)) / len(Xv)
        hist.append({"epoch": ep + 1, "train": tot / len(Xt), "val": vl})
        log(f"epoch {ep + 1:3d}  train {tot / len(Xt):.4f}  val {vl:.4f}  ({time.time() - t0:.1f}s)")
        if vl < best - 1e-5:
            best, best_state, bad = vl, copy.deepcopy(model.state_dict()), 0
        else:
            bad += 1
            if bad >= cfg.patience:
                log(f"early stop at epoch {ep + 1}")
                break
    model.load_state_dict(best_state)
    return model, hist


def run(cfg: Config) -> dict:
    set_seed(cfg.seed)
    download()
    train_df, test_df = load_subset(cfg.subset)
    split = split_units(train_df["unit"].unique(), seed=cfg.seed)
    pre = Preprocessor(N_CONDITIONS[cfg.subset]).fit(train_df[train_df["unit"].isin(split["train"])], seed=cfg.seed)
    tr_n, te_n = pre.transform(train_df), pre.transform(test_df)

    def win(name):
        return make_windows(tr_n, pre.features, cfg.window, cfg.cap, units=split[name])
    Xtr, ytr, *_ = win("train")
    Xva, yva, *_ = win("val")

    model = RULNet(len(pre.features), cfg.ch, cfg.dropout, cfg.norm)
    print(f"{cfg.subset} seed {cfg.seed}: {len(Xtr):,} train windows, {len(pre.features)} features, "
          f"{n_params(model):,} params")
    t0 = time.time()
    model, hist = fit(model, Xtr, ytr, Xva, yva, cfg)
    train_s = time.time() - t0

    # --- official NASA test: last window per engine only
    Xte, yte, yte_cap, ute, cte = make_windows(te_n, pre.features, cfg.window, cfg.cap, last_only=True)
    p = predict(model, Xte, cfg.cap, cfg.device)
    gbm = predict_gbm(fit_gbm(Xtr, np.minimum(ytr, cfg.cap), seed=cfg.seed), Xte)
    metrics = {
        "rmse_raw": rmse(p["q50"], yte), "rmse_capped": rmse(p["q50"], yte_cap),
        "mae_raw": mae(p["q50"], yte), "nasa_score": nasa_score(p["q50"], yte),
        "raw_q10_q90_coverage": float(np.mean((yte >= p["q10"]) & (yte <= p["q90"]))),
        "gbm_rmse_raw": rmse(gbm, yte), "gbm_rmse_capped": rmse(gbm, yte_cap),
        "epochs_run": len(hist), "train_seconds": round(train_s, 1), "params": n_params(model),
    }

    # --- save per-window predictions for calibration / policy work (Phase 4)
    preds = {}
    for name in ("val", "cal", "sim"):
        X, y, _, u, c = win(name)
        for k, v in predict(model, X, cfg.cap, cfg.device).items():
            preds[f"{name}_{k}"] = v
        preds[f"{name}_rul"], preds[f"{name}_unit"], preds[f"{name}_cycle"] = y, u, c
    for k, v in p.items():
        preds[f"test_{k}"] = v
    preds["test_rul"], preds["test_unit"], preds["test_cycle"] = yte, ute, cte

    out = Path(cfg.out) / f"{cfg.subset}_s{cfg.seed}"
    out.mkdir(parents=True, exist_ok=True)
    torch.save(model.state_dict(), out / "model.pt")
    pre.save(out / "preprocessor.json")
    (out / "config.json").write_text(json.dumps(asdict(cfg), indent=1))
    (out / "metrics.json").write_text(json.dumps({"metrics": metrics, "history": hist, "split": {
        k: v.tolist() for k, v in split.items()}}, indent=1))
    np.savez_compressed(out / "preds.npz", **preds)
    print(json.dumps(metrics, indent=1))
    return metrics


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    for f, v in asdict(Config()).items():
        ap.add_argument(f"--{f}", type=type(v), default=v)
    run(Config(**vars(ap.parse_args())))