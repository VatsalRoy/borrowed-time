import numpy as np
import pytest

from borrowed_time.data import (
    Preprocessor, download, load_subset, make_windows, split_units, window_array,
)


@pytest.fixture(scope="session")
def fd004():
    download()
    return load_subset("FD004")


def test_fd004_counts_match_files_not_readme(fd004):
    train, test = fd004
    assert train["unit"].nunique() == 249   # readme says 248
    assert test["unit"].nunique() == 248    # readme says 249


def test_train_rul_ends_at_zero(fd004):
    train, _ = fd004
    assert (train.groupby("unit")["rul"].min() == 0).all()


def test_split_is_disjoint_and_complete():
    units = np.arange(1, 250)
    s = split_units(units, seed=3)
    all_ids = np.concatenate(list(s.values()))
    assert len(all_ids) == len(set(all_ids)) == 249
    for a in s:
        for b in s:
            if a != b:
                assert not set(s[a]) & set(s[b])


def test_split_depends_on_seed():
    u = np.arange(100)
    assert not np.array_equal(split_units(u, seed=0)["train"], split_units(u, seed=1)["train"])


def test_window_padding_repeats_first_row():
    x = np.arange(12, dtype=float).reshape(4, 3)      # 4 cycles, 3 features
    w = window_array(x, window=5)
    assert w.shape == (4, 5, 3)
    assert np.array_equal(w[0], np.repeat(x[:1], 5, 0))          # all first row
    assert np.array_equal(w[3, -4:], x)                           # ends at row 3
    assert np.array_equal(w[3, 0], x[0])                          # padded


def test_preprocessor_fit_on_train_only_and_json_roundtrip(fd004, tmp_path):
    train, _ = fd004
    s = split_units(train["unit"].unique(), seed=0)
    tr = train[train["unit"].isin(s["train"])]
    p = Preprocessor(6).fit(tr)
    out = p.transform(tr)
    assert out["condition"].nunique() == 6
    assert np.abs(out[p.features].mean().to_numpy()).max() < 0.05
    assert {"s20", "s21"} <= set(p.features)          # not dropped
    p.save(tmp_path / "pre.json")
    q = Preprocessor.load(tmp_path / "pre.json")
    assert np.allclose(q.transform(tr)[p.features], out[p.features])


def test_make_windows_shapes_and_cap(fd004):
    train, test = fd004
    p = Preprocessor(6).fit(train)
    X, y, yc, u, c = make_windows(p.transform(test), p.features, 30, last_only=True)
    assert X.shape == (248, 30, len(p.features))
    assert y.max() > 125 and yc.max() == 125