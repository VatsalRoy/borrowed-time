"""Data pipeline for Borrowed Time.

Download -> load -> engine-level split -> per-condition normalisation -> windows.
"""
from __future__ import annotations

import io
import json
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

NASA_URL = "https://data.nasa.gov/docs/legacy/CMAPSSData.zip"
MIRROR_URL = (
    "https://raw.githubusercontent.com/hankroark/Turbofan-Engine-Degradation/"
    "master/CMAPSSData/{name}"
)
SETTINGS = ["set1", "set2", "set3"]
SENSORS = [f"s{i}" for i in range(1, 22)]
COLUMNS = ["unit", "cycle"] + SETTINGS + SENSORS
N_CONDITIONS = {"FD001": 1, "FD002": 6, "FD003": 1, "FD004": 6}
DEFAULT_DIR = Path(__file__).resolve().parent.parent / "data"


# ---------------------------------------------------------------- download
def _needed_files() -> list[str]:
    return [f"{p}_{s}.txt" for s in N_CONDITIONS for p in ("train", "test", "RUL")]


def download(dest: Path = DEFAULT_DIR) -> Path:
    """Fetch C-MAPSS into `dest`. Tries NASA first, then a GitHub mirror."""
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    if all((dest / f).exists() for f in _needed_files()):
        return dest
    try:
        print(f"Downloading {NASA_URL} ...")
        raw = urllib.request.urlopen(NASA_URL, timeout=60).read()
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            for member in zf.namelist():
                name = Path(member).name
                if name in _needed_files():
                    (dest / name).write_bytes(zf.read(member))
    except Exception as exc:  # noqa: BLE001
        print(f"NASA download failed ({exc}); using GitHub mirror.")
        for name in _needed_files():
            data = urllib.request.urlopen(MIRROR_URL.format(name=name), timeout=60).read()
            (dest / name).write_bytes(data)
    missing = [f for f in _needed_files() if not (dest / f).exists()]
    if missing:
        raise RuntimeError(f"Missing files after download: {missing}")
    return dest


# ---------------------------------------------------------------- loading
def _read(path: Path) -> pd.DataFrame:
    # Trailing spaces create phantom columns; usecols=range(26) drops them.
    df = pd.read_csv(path, sep=r"\s+", header=None, usecols=range(26))
    df.columns = COLUMNS
    df[["unit", "cycle"]] = df[["unit", "cycle"]].astype(int)
    return df


def load_subset(subset: str = "FD004", root: Path = DEFAULT_DIR):
    """Return (train, test) DataFrames, each with a true `rul` column.

    Train: rul = last cycle - cycle (engines run to failure).
    Test:  rul = NASA's RUL at the last cycle + (last cycle - cycle).
    Engine IDs are local to each file: train unit 1 != test unit 1.
    """
    root = Path(root)
    train = _read(root / f"train_{subset}.txt")
    test = _read(root / f"test_{subset}.txt")
    rul_end = np.loadtxt(root / f"RUL_{subset}.txt").astype(int)

    train["rul"] = train.groupby("unit")["cycle"].transform("max") - train["cycle"]
    last = test.groupby("unit")["cycle"].transform("max")
    test_units = np.sort(test["unit"].unique())
    if len(test_units) != len(rul_end):
        raise ValueError("RUL file length does not match number of test units")
    end_map = dict(zip(test_units, rul_end))
    test["rul"] = test["unit"].map(end_map) + (last - test["cycle"])
    return train, test


# ---------------------------------------------------------------- split
def split_units(units, fracs=(0.60, 0.10, 0.15, 0.15), seed: int = 0) -> dict:
    """Split engine IDs (never rows) into train/val/cal/sim."""
    units = np.array(sorted(set(int(u) for u in units)))
    if abs(sum(fracs) - 1.0) > 1e-9:
        raise ValueError("fracs must sum to 1")
    rng = np.random.default_rng(seed)
    perm = rng.permutation(units)
    n = len(perm)
    cuts = np.round(np.cumsum(fracs) * n).astype(int)
    parts = np.split(perm, cuts[:-1])
    return {name: np.sort(p) for name, p in zip(("train", "val", "cal", "sim"), parts)}


# ---------------------------------------------------------------- normalise
class Preprocessor:
    """Cluster operating settings into conditions, z-score sensors per condition.

    Fit on TRAIN engines only. Stores everything as plain lists so it can be
    saved to JSON and used at inference with numpy alone.
    """

    def __init__(self, n_conditions: int = 6, const_tol: float = 1e-4):
        self.n_conditions = n_conditions
        self.const_tol = const_tol

    # -- fitting
    def fit(self, df: pd.DataFrame, seed: int = 0) -> "Preprocessor":
        s = df[SETTINGS].to_numpy(float)
        self.set_mean = s.mean(0)
        self.set_std = s.std(0) + 1e-8
        z = (s - self.set_mean) / self.set_std
        if self.n_conditions == 1:
            self.centroids = z.mean(0, keepdims=True)
        else:
            from sklearn.cluster import KMeans  # only needed when fitting

            km = KMeans(self.n_conditions, n_init=10, random_state=seed).fit(z)
            self.centroids = km.cluster_centers_
        cond = self._assign(s)

        x = df[SENSORS].to_numpy(float)
        k, f = len(self.centroids), len(SENSORS)
        self.mean = np.zeros((k, f))
        self.std = np.ones((k, f))
        for c in range(k):
            xc = x[cond == c]
            self.mean[c] = xc.mean(0)
            self.std[c] = xc.std(0)
        # Drop a sensor only if it is constant in EVERY condition.
        # (Never drop by correlation with RUL: s20/s21 cancel across fault modes.)
        constant = (self.std < self.const_tol).all(0)
        self.features = [n for n, c in zip(SENSORS, constant) if not c]
        self.std = np.where(self.std < self.const_tol, 1.0, self.std)
        return self

    # -- inference
    def _assign(self, settings: np.ndarray) -> np.ndarray:
        z = (settings - self.set_mean) / self.set_std
        d = ((z[:, None, :] - self.centroids[None]) ** 2).sum(-1)
        return d.argmin(1)

    def transform_array(self, settings: np.ndarray, sensors: np.ndarray) -> np.ndarray:
        """settings (N,3), sensors (N,21) -> normalised features (N, F)."""
        cond = self._assign(np.asarray(settings, float))
        x = (np.asarray(sensors, float) - self.mean[cond]) / self.std[cond]
        idx = [SENSORS.index(n) for n in self.features]
        return x[:, idx].astype(np.float32)

    def transform(self, df: pd.DataFrame) -> pd.DataFrame:
        out = df[["unit", "cycle"] + (["rul"] if "rul" in df else [])].copy()
        feats = self.transform_array(df[SETTINGS].to_numpy(), df[SENSORS].to_numpy())
        out[self.features] = feats
        out["condition"] = self._assign(df[SETTINGS].to_numpy(float))
        return out

    # -- persistence
    def to_dict(self) -> dict:
        return {
            "n_conditions": self.n_conditions,
            "const_tol": self.const_tol,
            "set_mean": self.set_mean.tolist(),
            "set_std": self.set_std.tolist(),
            "centroids": self.centroids.tolist(),
            "mean": self.mean.tolist(),
            "std": self.std.tolist(),
            "features": self.features,
        }

    def save(self, path: Path) -> None:
        Path(path).write_text(json.dumps(self.to_dict(), indent=1))

    @classmethod
    def load(cls, path: Path) -> "Preprocessor":
        d = json.loads(Path(path).read_text())
        p = cls(d["n_conditions"], d["const_tol"])
        for key in ("set_mean", "set_std", "centroids", "mean", "std"):
            setattr(p, key, np.array(d[key]))
        p.features = d["features"]
        return p


# ---------------------------------------------------------------- windows
def window_array(x: np.ndarray, window: int = 30) -> np.ndarray:
    """One engine's features (T, F) -> windows (T, window, F).

    Window t ends at row t. Early rows are left-padded by repeating row 0,
    so even a 19-cycle test engine gets full-size windows.
    """
    x = np.asarray(x)
    pad = np.repeat(x[:1], window - 1, axis=0)
    xp = np.concatenate([pad, x], axis=0)
    idx = np.arange(len(x))[:, None] + np.arange(window)[None, :]
    return xp[idx]


def make_windows(df: pd.DataFrame, features: list[str], window: int = 30,
                 cap: int = 125, units=None, last_only: bool = False):
    """Build model inputs from a normalised DataFrame.

    Returns X (N, window, F) float32, y_raw (N,), y_capped (N,), unit (N,), cycle (N,).
    `rul` is used only as a label, never as an input feature.
    """
    if units is not None:
        df = df[df["unit"].isin(units)]
    xs, ys, us, cs = [], [], [], []
    for u, g in df.sort_values(["unit", "cycle"]).groupby("unit", sort=True):
        w = window_array(g[features].to_numpy(np.float32), window)
        rul = g["rul"].to_numpy()
        cyc = g["cycle"].to_numpy()
        if last_only:
            w, rul, cyc = w[-1:], rul[-1:], cyc[-1:]
        xs.append(w); ys.append(rul); cs.append(cyc)
        us.append(np.full(len(rul), u))
    X = np.concatenate(xs).astype(np.float32)
    y = np.concatenate(ys).astype(np.float32)
    return X, y, np.minimum(y, cap), np.concatenate(us), np.concatenate(cs)