"""Tests for dataset vocab, sequence windows and the piece-level split."""
import pytest

import dataset
from dataset import build_vocab, make_sequences

PIECE = [(60, 1.0), (62, 1.0), (64, 1.0), (65, 1.0), (67, 1.0), (69, 1.0)]


def test_make_sequences_hand_example():
    """Six known notes with seq_len=3 give the expected x and y windows."""
    vocab = build_vocab([PIECE])
    x, y = make_sequences([PIECE], vocab, seq_len=3)
    assert x.tolist() == [[0, 1, 2], [1, 2, 3], [2, 3, 4]]
    assert y.tolist() == [[1, 2, 3], [2, 3, 4], [3, 4, 5]]


def test_shapes_and_shift():
    """x and y are [N, seq_len] and y is x shifted by one step."""
    pieces = [PIECE * 3, PIECE[::-1] * 2]
    vocab = build_vocab(pieces)
    x, y = make_sequences(pieces, vocab, seq_len=4)
    assert x.dim() == 2 and x.shape == y.shape and x.shape[1] == 4
    assert x.shape[0] == (18 - 4) + (12 - 4)
    assert (y[:, :-1] == x[:, 1:]).all()


def test_stride_skips_windows():
    """A larger stride produces fewer windows."""
    vocab = build_vocab([PIECE])
    x, _ = make_sequences([PIECE], vocab, seq_len=2, stride=2)
    assert x.shape[0] == 2  # windows start at 0 and 2


def test_ids_within_vocab():
    """Every id in x and y is smaller than the vocab size."""
    pieces = [PIECE, [(None, 0.5), (60, 0.5), (72, 2.0), (60, 0.5), (None, 1.0)]]
    vocab = build_vocab(pieces)
    x, y = make_sequences(pieces, vocab, seq_len=2)
    assert x.max() < len(vocab) and y.max() < len(vocab)
    assert x.min() >= 0 and y.min() >= 0


def test_vocab_ids_contiguous_and_deterministic():
    """Vocab ids are 0..V-1 and two builds (even with reordered pieces) match."""
    pieces = [PIECE, [(None, 0.5), (60, 0.5), (72, 2.0)]]
    v1 = build_vocab(pieces)
    v2 = build_vocab(pieces)
    v3 = build_vocab(pieces[::-1])
    assert sorted(v1.values()) == list(range(len(v1)))
    assert v1 == v2 == v3


def test_rests_sort_after_pitches():
    """Rest tokens get the highest ids so sorting never compares None with ints."""
    vocab = build_vocab([[(None, 1.0), (60, 1.0), (None, 0.5)]])
    assert vocab[(60, 1.0)] == 0
    assert vocab[(None, 0.5)] == 1 and vocab[(None, 1.0)] == 2


def test_get_data_splits_by_piece(monkeypatch):
    """The last piece goes to validation and none of its tokens appear in training."""
    # each made-up piece uses its own pitch range so tokens identify the piece
    pieces = [[(40 + 10 * p + k, 1.0) for k in range(10)] for p in range(5)]
    monkeypatch.setattr(dataset, "load_pieces", lambda n_pieces=30: pieces)

    train_x, train_y, val_x, val_y, vocab = dataset.get_data(5, seq_len=3, val_fraction=0.2)

    assert len(vocab) == 50
    assert train_x.shape == (4 * 7, 3)
    assert val_x.shape == (1 * 7, 3)
    train_ids = set(train_x.flatten().tolist()) | set(train_y.flatten().tolist())
    val_ids = set(val_x.flatten().tolist()) | set(val_y.flatten().tolist())
    assert train_ids.isdisjoint(val_ids)


def test_get_data_always_has_validation_piece(monkeypatch):
    """Even a tiny val_fraction keeps at least one piece for validation."""
    pieces = [[(50 + 10 * p + k, 1.0) for k in range(8)] for p in range(3)]
    monkeypatch.setattr(dataset, "load_pieces", lambda n_pieces=30: pieces)
    _, _, val_x, _, _ = dataset.get_data(3, seq_len=3, val_fraction=0.01)
    assert val_x.shape[0] == 5
