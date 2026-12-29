"""Tests for sampling, generation and MIDI export."""
import torch

from generate import generate, ids_to_midi, sample_next
from midi_data import load_notes
from model import MusicLSTM

VOCAB = 10


def make_model():
    torch.manual_seed(0)
    return MusicLSTM(VOCAB, emb_dim=8, hidden=16)


def test_sample_next_in_range():
    """sample_next returns an int id inside the vocab."""
    torch.manual_seed(0)
    for _ in range(20):
        idx = sample_next(torch.randn(VOCAB), temperature=1.0, top_k=0)
        assert isinstance(idx, int) and 0 <= idx < VOCAB


def test_top_k_one_is_argmax():
    """With top_k=1 the highest logit is always chosen."""
    logits = torch.tensor([0.1, 2.0, 1.9, -1.0, 0.5])
    torch.manual_seed(0)
    assert all(sample_next(logits, 5.0, 1) == 1 for _ in range(30))


def test_top_k_limits_choices():
    """With top_k=2 only the two highest logits are ever sampled."""
    logits = torch.tensor([0.0, 1.0, 1.1, 0.2, 0.3])
    torch.manual_seed(0)
    seen = {sample_next(logits, 1.0, 2) for _ in range(100)}
    assert seen <= {1, 2}


def test_low_temperature_is_argmax():
    """A very low temperature picks the highest logit every time."""
    logits = torch.tensor([0.1, 0.3, 2.0, 1.9, 0.5])
    torch.manual_seed(0)
    assert all(sample_next(logits, 0.01, 0) == 2 for _ in range(30))


def test_same_seed_same_output():
    """The same torch seed reproduces the same generated sequence."""
    model = make_model()
    torch.manual_seed(42)
    a = generate(model, [1, 2, 3], 15, 1.0, 5)
    torch.manual_seed(42)
    b = generate(model, [1, 2, 3], 15, 1.0, 5)
    assert a == b


def test_generate_length_and_seed_prefix():
    """generate returns seed + length ids, keeps the seed, and all ids are valid."""
    model = make_model()
    seed = [4, 5, 6, 7]
    out = generate(model, seed, 12, 0.8, 3)
    assert len(out) == len(seed) + 12
    assert out[: len(seed)] == seed
    assert all(0 <= i < VOCAB for i in out)


def test_ids_to_midi_round_trip(tmp_path):
    """Writing ids to MIDI and reading them back gives the original tokens."""
    # two full 4/4 measures, so no note is split by a barline when read back
    tokens = [(60, 1.0), (62, 0.5), (None, 1.0), (64, 1.5), (65, 2.0), (67, 1.0), (69, 1.0)]
    inv = dict(enumerate(tokens))
    path = str(tmp_path / "out" / "tune.mid")
    ids_to_midi(list(range(len(tokens))), inv, path)
    assert load_notes(path) == tokens
