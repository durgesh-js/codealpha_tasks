# Music Generation

An LSTM that learns from Bach chorales and writes new melodies as MIDI files.

## How it works

1. `src/midi_data.py` reads a piece with music21 and returns one voice as a list of `(pitch, duration)` pairs. A rest has pitch `None`.
2. `src/dataset.py` maps each distinct pair to an integer id, then cuts the pieces into windows of 16 notes. The target for each window is the same window shifted forward by one note. The last 20% of the pieces are held out for validation.
3. `src/model.py` is an embedding layer, a one-layer LSTM and a linear layer that scores every possible next token.
4. `src/train.py` trains with cross-entropy loss and Adam, prints train and validation loss each epoch, and saves the checkpoint with the lowest validation loss to `models/`.
5. `src/generate.py` feeds a seed of notes to the model, samples the next note, feeds it back in, and writes the result to `outputs/`. Sampling supports temperature and top-k.

Training data is the first 30 Bach chorales in music21's bundled corpus (see `data/SOURCES.md`).

## Setup

Requires Python 3.13.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

`requirements.lock.txt` pins the exact versions that were tested.

## Usage

```powershell
python src\train.py
python src\generate.py
```

`generate.py` writes `outputs/sample_001.mid`. Options:

| Option | Default | Meaning |
|---|---|---|
| `--length` | 64 | Notes to generate after the seed |
| `--temperature` | 0.8 | Lower is safer, higher is more varied |
| `--top-k` | 10 | Sample only from the k most likely notes (0 for all) |
| `--seed` | 0 | Random seed, for repeatable output |
| `--out` | `outputs/sample_001.mid` | Output file |

## Samples

Generated with the checkpoint in `models/` and seed 0. MIDI files, so they need a MIDI player.

| File | Command |
|---|---|
| `outputs/sample_001.mid` | `python src\generate.py` |
| `outputs/sample_002.mid` | `python src\generate.py --temperature 0.5 --out outputs\sample_002.mid` |
| `outputs/sample_003.mid` | `python src\generate.py --temperature 1.2 --out outputs\sample_003.mid` |

## Tests

```powershell
python -m pytest tests -q
```

## Files

```
src/midi_data.py   Read MIDI or corpus pieces into notes
src/dataset.py     Vocabulary, windows, train/validation split
src/model.py       LSTM model
src/train.py       Training loop and checkpointing
src/generate.py    Sampling and MIDI export
tests/             pytest tests for each module
data/SOURCES.md    Data source and licence
```

## Results and limitations

- The vocabulary has 127 tokens. Guessing at random gives a loss of about 4.84. The best validation loss is about 3.53, reached at epoch 10.
- After epoch 10 the validation loss rises while the training loss keeps falling, so the model starts to memorise. The saved checkpoint is from epoch 10.
- The training set is small (about 970 windows), so the output follows local patterns such as scale steps and a steady rhythm, not long-range structure.
- It models a single voice. Chords and the other three voices are skipped.
- Reading a generated file back with music21 can split notes that cross a bar line, so a round trip does not always return the original notes exactly.
