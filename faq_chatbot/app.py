"""Flask web server: exposes the FAQ matcher as a JSON API.

Run:  python app.py        then open http://127.0.0.1:5000
"""

from flask import Flask, jsonify, render_template, request

from chatbot.matcher import FAQMatcher, MatchResult

FALLBACK_MESSAGE = (
    "Sorry, I don't have an answer for that. I can help with internships, "
    "placements, resumes, interviews, career paths and job preparation. "
    "Try one of the questions below."
)


def serialize(result: MatchResult) -> dict:
    """Turn a MatchResult into a plain dict that can be sent as JSON."""
    body = {
        "status": result.status,
        "confidence": round(result.score, 2),
        "suggestions": list(result.suggestions),
        "top_matches": [{"question": q, "score": sc} for q, sc in result.top_matches],
        "answer": None,
        "category": None,
        "matched_question": None,
    }
    if result.status in ("answer", "unsure") and result.faq:
        body["answer"] = result.faq.answer
        body["category"] = result.faq.category
        # For "unsure", the UI shows: "Did you mean: <matched_question>?"
        body["matched_question"] = result.faq.questions[0]
    else:
        body["answer"] = FALLBACK_MESSAGE
    return body


def create_app(matcher=None):
    app = Flask(__name__)
    app.json.sort_keys = False  # keep topics in the order they appear in faqs.json
    app.config["MAX_CONTENT_LENGTH"] = 10 * 1024  # reject request bodies over 10 KB
    # Built ONCE at startup (learns the vocabulary and builds the matrix).
    matcher = matcher or FAQMatcher()

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/api/health")
    def health():
        return jsonify(status="ok", faqs=len(matcher.faqs))

    @app.get("/api/topics")
    def topics():
        return jsonify(topics=matcher.topics())

    @app.get("/api/suggestions")
    def suggestions():
        return jsonify(suggestions=list(matcher.suggested_questions(6)))

    @app.post("/api/ask")
    def ask():
        data = request.get_json(silent=True)  # None if body isn't valid JSON
        if not isinstance(data, dict):
            return jsonify(error="Request body must be a JSON object."), 400
        question = data.get("question")
        if not isinstance(question, str):
            return jsonify(error="'question' must be a string."), 400
        if not question.strip():
            return jsonify(error="Please type a question."), 400

        result = matcher.ask(question)
        if result.status == "invalid":  # e.g. longer than 500 characters
            return jsonify(error="Question is too long (max 500 characters)."), 400
        return jsonify(serialize(result))

    # Return JSON (not HTML error pages) so the front end can always parse replies.
    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="Not found."), 404

    @app.errorhandler(405)
    def method_not_allowed(_):
        return jsonify(error="Method not allowed."), 405

    @app.errorhandler(413)
    def too_large(_):
        return jsonify(error="Request too large."), 413

    @app.errorhandler(500)
    def server_error(_):
        return jsonify(error="Something went wrong on the server."), 500

    return app


if __name__ == "__main__":
    # debug=False: the debugger lets anyone run code if the server is exposed.
    create_app().run(host="127.0.0.1", port=5000, debug=False)
