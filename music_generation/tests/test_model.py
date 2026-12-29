"""Tests for MusicLSTM."""
import torch

from model import MusicLSTM

VOCAB = 11


def make_model(layers=1):
    torch.manual_seed(0)
    return MusicLSTM(VOCAB, emb_dim=8, hidden=16, layers=layers)


def test_output_shape():
    """Logits have shape [batch, seq, vocab]."""
    logits, _ = make_model()(torch.randint(0, VOCAB, (3, 5)))
    assert logits.shape == (3, 5, VOCAB)


def test_returns_state_and_accepts_it():
    """The (h, c) state is returned and can be fed back for the next step."""
    model = make_model(layers=2)
    _, (h, c) = model(torch.randint(0, VOCAB, (3, 5)))
    assert h.shape == (2, 3, 16) and c.shape == (2, 3, 16)
    logits, _ = model(torch.randint(0, VOCAB, (3, 1)), (h, c))
    assert logits.shape == (3, 1, VOCAB)


def test_state_carries_memory():
    """Stepping one token at a time with state matches running the whole sequence."""
    model = make_model().eval()
    x = torch.randint(0, VOCAB, (1, 6))
    with torch.no_grad():
        full, _ = model(x)
        state, steps = None, []
        for t in range(6):
            out, state = model(x[:, t : t + 1], state)
            steps.append(out)
    assert torch.allclose(full, torch.cat(steps, dim=1), atol=1e-5)


def test_backward_gives_gradients_for_all_parameters():
    """After backward every parameter has a gradient."""
    model = make_model()
    logits, _ = model(torch.randint(0, VOCAB, (4, 6)))
    logits.sum().backward()
    for name, p in model.named_parameters():
        assert p.grad is not None, name
