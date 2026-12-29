"""Tests for midi_data.load_notes."""
from music21 import note, stream

from midi_data import load_notes


def test_corpus_piece_has_valid_notes():
    """A corpus chorale loads as non-empty (pitch, duration) pairs with sane values."""
    notes = load_notes("bach/bwv66.6")
    assert len(notes) > 0
    for pitch, dur in notes:
        assert isinstance(pitch, int) and 0 <= pitch <= 127
        assert dur > 0


def test_rest_has_pitch_none(tmp_path):
    """A rest in a MIDI file is returned with pitch None and its duration."""
    s = stream.Stream()
    s.append(note.Note(60, quarterLength=1.0))
    s.append(note.Rest(quarterLength=2.0))
    s.append(note.Note(64, quarterLength=1.0))
    path = str(tmp_path / "rest.mid")
    s.write("midi", fp=path)

    assert load_notes(path) == [(60, 1.0), (None, 2.0), (64, 1.0)]
