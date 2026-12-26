# CareerPilot

A simple FAQ chatbot for internship, placement, resume, interview and career questions. Type a question or pick a topic, and it replies with the closest answer from a prepared list.

![CareerPilot](docs/screenshot.png)

## How it works

Each FAQ in `data/faqs.json` is converted to a TF-IDF vector. A question is matched to the closest FAQ using cosine similarity. If the match is weak, it asks "Did you mean…?", and if there is no match, it suggests other questions.

Built with Python, Flask and scikit-learn. It runs offline and needs no API key.

## Run

```bash
python -m venv .venv
.\.venv\Scripts\Activate.ps1      # Windows. On macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:5000

## Files

```
app.py                 Flask server and API
chatbot/matcher.py     Matching logic
chatbot/knowledge_base.py   Loads the FAQ file
data/faqs.json         Questions and answers
templates/, static/    Web page
```

To add an FAQ, add an entry to `data/faqs.json` and restart.

## Limitations

Matching is based on shared words, not meaning, so a question worded very differently from the stored ones may not match. Answers are general guidance.
