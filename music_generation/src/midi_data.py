"""Read a MIDI file or a music21 corpus piece and return its melody as notes."""
import sys

from music21 import converter, corpus, note

REST = None  # pitch value used for rests


def load_notes(source, part_index=0):
    """Return a list of (pitch, duration) for one part of a piece.

    source: path to a .mid file, or a music21 corpus id such as 'bach/bwv66.6'.
    pitch: MIDI number (60 = middle C), or None for a rest.
    duration: length in quarter notes (1.0 = quarter note).
    """
    try:
        score = corpus.parse(source)
    except Exception:
        score = converter.parse(source)

    part = score.parts[part_index] if score.parts else score
    notes = []
    for el in part.flatten().notesAndRests:
        if isinstance(el, note.Note):
            notes.append((el.pitch.midi, float(el.quarterLength)))
        elif isinstance(el, note.Rest):
            notes.append((REST, float(el.quarterLength)))
        # chords are skipped: the model handles one note at a time
    return notes


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "bach/bwv66.6"
    result = load_notes(src)
    print(f"{src}: {len(result)} notes")
    for pitch, dur in result[:20]:
        print(pitch, dur)
