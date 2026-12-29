"""Small LSTM that predicts the next token at every position."""
import torch.nn as nn


class MusicLSTM(nn.Module):
    def __init__(self, vocab_size, emb_dim=32, hidden=128, layers=1):
        super().__init__()
        self.embed = nn.Embedding(vocab_size, emb_dim)
        self.lstm = nn.LSTM(emb_dim, hidden, num_layers=layers, batch_first=True)
        self.out = nn.Linear(hidden, vocab_size)

    def forward(self, x, state=None):
        # x: [batch, seq_len] token ids
        e = self.embed(x)                # [batch, seq_len, emb_dim]
        h, state = self.lstm(e, state)   # [batch, seq_len, hidden]
        logits = self.out(h)             # [batch, seq_len, vocab_size]
        return logits, state
