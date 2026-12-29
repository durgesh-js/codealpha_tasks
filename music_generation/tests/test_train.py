"""Tests for train.run_epoch."""
import math

import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from model import MusicLSTM
from train import run_epoch

VOCAB = 12


def make_loader(n=16, seq_len=5, batch_size=8):
    g = torch.Generator().manual_seed(0)
    x = torch.randint(0, VOCAB, (n, seq_len), generator=g)
    y = torch.randint(0, VOCAB, (n, seq_len), generator=g)
    return DataLoader(TensorDataset(x, y), batch_size=batch_size)


def make_model():
    torch.manual_seed(0)
    return MusicLSTM(VOCAB, emb_dim=8, hidden=16)


def snapshot(model):
    return [p.detach().clone() for p in model.parameters()]


def changed(before, model):
    return any(not torch.equal(a, b) for a, b in zip(before, model.parameters()))


def test_training_step_changes_weights():
    """An epoch with an optimizer updates the weights and returns a finite loss."""
    model = make_model()
    before = snapshot(model)
    opt = torch.optim.Adam(model.parameters(), lr=1e-2)
    loss = run_epoch(model, make_loader(), nn.CrossEntropyLoss(), VOCAB, opt)
    assert math.isfinite(loss)
    assert changed(before, model)


def test_eval_epoch_leaves_weights_alone():
    """An epoch without an optimizer does not change any weights."""
    model = make_model()
    before = snapshot(model)
    loss = run_epoch(model, make_loader(), nn.CrossEntropyLoss(), VOCAB)
    assert math.isfinite(loss)
    assert not changed(before, model)
    assert all(p.grad is None for p in model.parameters())


def test_initial_loss_near_log_vocab():
    """A freshly initialised model has loss close to ln(vocab)."""
    loss = run_epoch(make_model(), make_loader(n=64), nn.CrossEntropyLoss(), VOCAB)
    assert abs(loss - math.log(VOCAB)) < 0.3


def test_training_reduces_loss_on_fixed_data():
    """Repeated training epochs on one small set lower the loss."""
    model = make_model()
    loader = make_loader()
    loss_fn = nn.CrossEntropyLoss()
    opt = torch.optim.Adam(model.parameters(), lr=1e-2)
    first = run_epoch(model, loader, loss_fn, VOCAB, opt)
    for _ in range(30):
        last = run_epoch(model, loader, loss_fn, VOCAB, opt)
    assert last < first
