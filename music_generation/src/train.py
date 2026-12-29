"""Train the LSTM on Bach chorales and save the best checkpoint."""
import os

import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from dataset import get_data
from model import MusicLSTM

EPOCHS = 30
BATCH_SIZE = 64
LR = 1e-3
SEED = 0
CKPT = os.path.join(os.path.dirname(__file__), "..", "models", "music_lstm.pt")


def run_epoch(model, loader, loss_fn, vocab_size, optimizer=None):
    """One pass over the loader. Trains if an optimizer is given, else only measures."""
    training = optimizer is not None
    model.train(training)
    total, count = 0.0, 0
    with torch.set_grad_enabled(training):
        for x, y in loader:
            logits, _ = model(x)                       # [batch, seq_len, vocab]
            loss = loss_fn(logits.reshape(-1, vocab_size), y.reshape(-1))
            if training:
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
            total += loss.item() * x.size(0)
            count += x.size(0)
    return total / count


def main():
    torch.manual_seed(SEED)
    tx, ty, vx, vy, vocab = get_data()
    V = len(vocab)
    train_loader = DataLoader(TensorDataset(tx, ty), batch_size=BATCH_SIZE, shuffle=True)
    val_loader = DataLoader(TensorDataset(vx, vy), batch_size=BATCH_SIZE)

    model = MusicLSTM(V)
    loss_fn = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=LR)

    best_val = float("inf")
    os.makedirs(os.path.dirname(CKPT), exist_ok=True)
    for epoch in range(1, EPOCHS + 1):
        train_loss = run_epoch(model, train_loader, loss_fn, V, optimizer)
        val_loss = run_epoch(model, val_loader, loss_fn, V)
        saved = ""
        if val_loss < best_val:
            best_val = val_loss
            torch.save({"state_dict": model.state_dict(), "vocab": vocab}, CKPT)
            saved = " *saved"
        print(f"epoch {epoch:2d}  train {train_loss:.4f}  val {val_loss:.4f}{saved}")


if __name__ == "__main__":
    main()
