"""Loads and validates the FAQ knowledge base (data/faqs.json)."""

import json
from dataclasses import dataclass
from pathlib import Path

# Path is relative to this file, so it works on any computer.
DEFAULT_FAQ_PATH = Path(__file__).resolve().parent.parent / "data" / "faqs.json"


@dataclass(frozen=True)
class FAQ:
    id: str
    category: str
    questions: tuple  # several phrasings of the same question
    answer: str


def load_faqs(path=DEFAULT_FAQ_PATH):
    """Read the JSON file and return a list of FAQ objects.

    Raises ValueError with a clear message if the data is malformed,
    so mistakes in the file are caught at startup, not mid-conversation.
    """
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)

    if not isinstance(raw, list) or not raw:
        raise ValueError("FAQ file must contain a non-empty list.")

    faqs, seen_ids = [], set()
    for i, item in enumerate(raw):
        try:
            faq = FAQ(
                id=str(item["id"]).strip(),
                category=str(item["category"]).strip(),
                questions=tuple(q.strip() for q in item["questions"] if q.strip()),
                answer=str(item["answer"]).strip(),
            )
        except (KeyError, TypeError, AttributeError) as exc:
            raise ValueError(f"FAQ entry #{i} is malformed: {exc!r}") from exc

        if not faq.id or not faq.questions or not faq.answer:
            raise ValueError(f"FAQ entry #{i} ({faq.id!r}) needs an id, questions and an answer.")
        if faq.id in seen_ids:
            raise ValueError(f"Duplicate FAQ id: {faq.id!r}")
        seen_ids.add(faq.id)
        faqs.append(faq)
    return faqs
