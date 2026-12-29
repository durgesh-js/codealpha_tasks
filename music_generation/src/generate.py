"""Generate a melody from the trained LSTM and save it as a MIDI file."""
import argparse
import os

import torch
from music21 import note, stream

from dataset import get_data
from model import MusicLSTM

ROOT = os.path.join(os.path.dirname(__file__), "..")
CKPT = os.path.join(ROOT, "models", "music_lstm.pt")


def sample_next(logits, temperature, top_k):
    """Pick one token id from logits of shape [vocab]."""
    logits = logits / temperature
    if top_k:
        kth = torch.topk(logits, top_k).values[-1]
        logits = logits.masked_fill(logits < kth, float("-inf"))
    probs = torch.softmax(logits, dim=-1)
    return torch.multinomial(probs, 1).item()


@torch.no_grad()
def generate(model, seed_ids, length, temperature, top_k):
    """Autoregressive generation: each sampled token is fed back in as the next input."""
    model.eval()
    x = torch.tensor([seed_ids])                       # [1, seed_len]
    logits, state = model(x)                           # read the seed, build up memory
    out = list(seed_ids)
    for _ in range(length):
        nxt = sample_next(logits[0, -1], temperature, top_k)   # last position predicts next
        out.append(nxt)
        logits, state = model(torch.tensor([[nxt]]), state)    # [1, 1] input, reuse memory
    return out


def ids_to_midi(ids, inv_vocab, path):
    s = stream.Stream()
    for i in ids:
        pitch, dur = inv_vocab[i]
        s.append(note.Rest(quarterLength=dur) if pitch is None else note.Note(pitch, quarterLength=dur))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    s.write("midi", fp=path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--length", type=int, default=64)
    ap.add_argument("--temperature", type=float, default=0.8)
    ap.add_argument("--top-k", type=int, default=10)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--out", default=os.path.join(ROOT, "outputs", "sample_001.mid"))
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    ckpt = torch.load(CKPT)
    vocab = ckpt["vocab"]
    inv = {i: t for t, i in vocab.items()}
    model = MusicLSTM(len(vocab))
    model.load_state_dict(ckpt["state_dict"])

    _, _, vx, _, _ = get_data()
    seed_ids = vx[0, :8].tolist()                      # first 8 notes of a validation piece
    ids = generate(model, seed_ids, args.length, args.temperature, args.top_k)
    ids_to_midi(ids, inv, args.out)

    print("seed     :", [inv[i] for i in seed_ids])
    print("generated:", [inv[i] for i in ids[8:20]], "...")
    print(f"wrote {len(ids)} notes to {args.out}")


if __name__ == "__main__":
    main()
