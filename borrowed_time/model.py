"""RULNet: a small dilated-CNN that predicts RUL quantiles + P(fail within 30 cycles).

Input  x: (batch, window, features)
Output q: (batch, 3) = q10, q50, q90 in SCALED units (RUL / cap), never crossing
       logit: (batch,) = log-odds that the engine fails within `horizon` cycles
"""
from __future__ import annotations

import torch
import torch.nn as nn
import torch.nn.functional as F

QUANTILES = (0.1, 0.5, 0.9)


def make_norm(kind: str, ch: int) -> nn.Module:
    # Tested on FD001: group beat batch and none, so it is the default.
    # "batch" is kept for the ablation table.
    if kind == "group":
        return nn.GroupNorm(8, ch)
    if kind == "batch":
        return nn.BatchNorm1d(ch)
    return nn.Identity()


class ResBlock(nn.Module):
    def __init__(self, ch: int, dilation: int, dropout: float, norm: str = "group"):
        super().__init__()
        self.conv1 = nn.Conv1d(ch, ch, 3, padding=dilation, dilation=dilation)
        self.conv2 = nn.Conv1d(ch, ch, 3, padding=dilation, dilation=dilation)
        self.norm1 = make_norm(norm, ch)
        self.norm2 = make_norm(norm, ch)
        self.drop = nn.Dropout(dropout)

    def forward(self, x):
        h = self.drop(F.gelu(self.norm1(self.conv1(x))))
        h = self.norm2(self.conv2(h))
        return F.gelu(x + h)


class RULNet(nn.Module):
    def __init__(self, n_features: int, ch: int = 64, dropout: float = 0.2, norm: str = "group"):
        super().__init__()
        self.stem = nn.Conv1d(n_features, ch, 5, padding=2)
        self.blocks = nn.Sequential(*[ResBlock(ch, d, dropout, norm) for d in (1, 2, 4)])
        self.mlp = nn.Sequential(nn.Linear(2 * ch, 64), nn.GELU(), nn.Dropout(dropout))
        self.q_head = nn.Linear(64, 3)      # median, lower gap, upper gap
        self.fail_head = nn.Linear(64, 1)

    def forward(self, x):
        h = self.blocks(F.gelu(self.stem(x.transpose(1, 2))))      # (B, ch, W)
        h = torch.cat([h[:, :, -1], h.mean(2)], dim=1)              # last step + mean
        h = self.mlp(h)
        raw = self.q_head(h)
        med = raw[:, 0]
        lo = med - F.softplus(raw[:, 1])                            # q10 <= q50
        hi = med + F.softplus(raw[:, 2])                            # q90 >= q50
        return torch.stack([lo, med, hi], dim=1), self.fail_head(h).squeeze(1)


def pinball(q_pred: torch.Tensor, y: torch.Tensor, quantiles=QUANTILES) -> torch.Tensor:
    """Quantile (pinball) loss averaged over the three quantiles."""
    tau = torch.tensor(quantiles, device=q_pred.device)
    diff = y[:, None] - q_pred
    return torch.maximum(tau * diff, (tau - 1) * diff).mean()


def rul_loss(q_pred, logit, y_scaled, fail_label, bce_weight: float = 0.3):
    return pinball(q_pred, y_scaled) + bce_weight * F.binary_cross_entropy_with_logits(logit, fail_label)


def n_params(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters())