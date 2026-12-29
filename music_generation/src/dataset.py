"""Turn notes into integer tokens and (input, target) training sequences."""
import torch
from music21 import corpus

from midi_data import load_notes


def load_pieces(n_pieces=30):
    """Return a list of note lists, one per Bach chorale from the music21 corpus."""
    paths = corpus.getComposer("bach")[:n_pieces]
    return [load_notes(str(p)) for p in paths]


def build_vocab(pieces):
    """Map every distinct (pitch, duration) pair to an integer id."""
    tokens = sorted({n for piece in pieces for n in piece}, key=lambda t: (t[0] is None, t[0] or 0, t[1]))
    return {tok: i for i, tok in enumerate(tokens)}


def make_sequences(pieces, vocab, seq_len=16, stride=1):
    """Cut pieces into windows. Target is the input shifted by one step.

    Returns x, y: LongTensors of shape [num_seqs, seq_len].
    """
    xs, ys = [], []
    for piece in pieces:
        ids = [vocab[n] for n in piece]
        # window of seq_len + 1 ids gives input ids[:-1] and target ids[1:]
        for i in range(0, len(ids) - seq_len, stride):
            window = ids[i : i + seq_len + 1]
            xs.append(window[:-1])
            ys.append(window[1:])
    return torch.tensor(xs), torch.tensor(ys)


def get_data(n_pieces=30, seq_len=16, val_fraction=0.2):
    """Split by piece (so validation music is never seen in training)."""
    pieces = load_pieces(n_pieces)
    vocab = build_vocab(pieces)
    n_val = max(1, int(len(pieces) * val_fraction))
    train_x, train_y = make_sequences(pieces[:-n_val], vocab, seq_len)
    val_x, val_y = make_sequences(pieces[-n_val:], vocab, seq_len)
    return train_x, train_y, val_x, val_y, vocab


if __name__ == "__main__":
    tx, ty, vx, vy, vocab = get_data()
    print("vocab size:", len(vocab))
    print("train x/y:", tuple(tx.shape), tuple(ty.shape))
    print("val   x/y:", tuple(vx.shape), tuple(vy.shape))
    inv = {i: t for t, i in vocab.items()}
    print("first input ids :", tx[0].tolist())
    print("first target ids:", ty[0].tolist())
    print("first input notes:", [inv[i] for i in tx[0].tolist()[:5]])
