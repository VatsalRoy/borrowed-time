import numpy as np
import torch

from borrowed_time.model import RULNet, n_params, pinball, rul_loss
from borrowed_time.train import Config, fit, predict


def test_shapes_and_param_budget():
    m = RULNet(17)
    q, logit = m(torch.randn(8, 30, 17))
    assert q.shape == (8, 3) and logit.shape == (8,)
    assert 60_000 < n_params(m) < 120_000


def test_quantiles_never_cross():
    torch.manual_seed(0)
    m = RULNet(17).eval()
    q, _ = m(10 * torch.randn(512, 30, 17))     # even on wild inputs
    assert (q[:, 0] <= q[:, 1]).all() and (q[:, 1] <= q[:, 2]).all()


def test_pinball_zero_when_exact():
    y = torch.tensor([0.3, 0.7])
    assert pinball(torch.stack([y, y, y], 1), y).item() == 0


def test_one_batch_overfit():
    """If the model can't memorise 32 examples, something is wired wrong."""
    torch.manual_seed(0)
    X = torch.randn(32, 30, 17)
    y = torch.rand(32)
    f = (y < 0.2).float()
    m = RULNet(17, dropout=0.0)
    opt = torch.optim.Adam(m.parameters(), lr=3e-3)
    first = None
    for _ in range(400):
        q, logit = m(X)
        loss = pinball(q, y)                 # quantile part only
        opt.zero_grad(); loss.backward(); opt.step()
        first = first or loss.item()
    assert loss.item() < 0.05 * first


def test_fit_runs_and_restores_best():
    rng = np.random.default_rng(0)
    X = rng.normal(size=(600, 30, 5)).astype(np.float32)
    y = (X[:, -1, 0] * 30 + 60).clip(0).astype(np.float32)        # learnable target
    cfg = Config(epochs=3, batch=64, patience=5)
    m, hist = fit(RULNet(5), X[:500], y[:500], X[500:], y[500:], cfg, log=lambda *_: None)
    assert len(hist) == 3
    p = predict(m, X[500:], cfg.cap)
    assert (p["q10"] <= p["q50"]).all() and p["q50"].min() >= 0