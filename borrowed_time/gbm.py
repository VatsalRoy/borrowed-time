"""Gradient-boosting baseline on hand-built window features.

Keeps the deep model honest: if a GBM on simple features matches it,
deep learning has not earned its place.
"""
import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor


def window_features(X: np.ndarray) -> np.ndarray:
    """X (N, W, F) -> (N, 4F): last value, mean, std, linear trend per sensor."""
    w = X.shape[1]
    t = np.arange(w) - (w - 1) / 2
    slope = np.einsum("nwf,w->nf", X, t) / (t ** 2).sum()
    return np.concatenate([X[:, -1], X.mean(1), X.std(1), slope], axis=1)


def fit_gbm(X, y, seed: int = 0) -> HistGradientBoostingRegressor:
    model = HistGradientBoostingRegressor(
        max_iter=400, learning_rate=0.05, max_leaf_nodes=31,
        l2_regularization=1.0, early_stopping=True, validation_fraction=0.1,
        random_state=seed,
    )
    return model.fit(window_features(X), y)


def predict_gbm(model, X) -> np.ndarray:
    return np.clip(model.predict(window_features(X)), 0, None)