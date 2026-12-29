# Data sources

| Source | What | How it is used | Licence |
|---|---|---|---|
| music21 bundled corpus (`corpus.getComposer('bach')`, first 30 pieces) | J. S. Bach chorales, encoded by the music21 project | Read through `music21.corpus`; first voice of each piece; no files copied into this repo | Compositions are public domain (composer d. 1750). The encodings ship with music21 10.5.3; confirm the corpus licence in the music21 documentation before redistributing any corpus files |

No MIDI files are stored in `data/` (the folder is git-ignored).
