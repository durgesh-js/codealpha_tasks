
from flask import Flask, jsonify, request
from backend.gemini_service import translate_text
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "message": "AI Language Translator API is running!",
        "status": "success"
    }), 200


@app.route("/translate", methods=["POST"])
def translate():

    # 1. Check whether the request contains JSON
    if not request.is_json:
        return jsonify({
            "error": "Request must contain JSON data"
        }), 400

    data = request.get_json()

    if not isinstance(data, dict):
        return jsonify({
            "error": "JSON data must be an object"
        }), 400

    # 2. Extract input values
    text = data.get("text")
    source_language = data.get("source_language")
    target_language = data.get("target_language")

    # 3. Validate inputs
    if not isinstance(text, str) or not text.strip():
        return jsonify({"error": "Text must be a non-empty string"}), 400

    if not isinstance(source_language, str) or not source_language.strip():
        return jsonify({"error": "Source language is required"}), 400

    if not isinstance(target_language, str) or not target_language.strip():
        return jsonify({"error": "Target language is required"}), 400

    # 4. Perform translation using Gemini
    try:
        translated_text = translate_text(
            text.strip(),
            source_language.strip(),
            target_language.strip()
        )

        if not translated_text:
            return jsonify({"error": "Translation returned empty"}), 502

        # 5. Return translated result
        return jsonify({
            "original_text": text.strip(),
            "source_language": source_language.strip(),
            "target_language": target_language.strip(),
            "translated_text": translated_text,
            "status": "success"
        }), 200

    except Exception:
        app.logger.exception("Translation failed")
        return jsonify({
            "error": "Translation service failed. Please try again."
        }), 502


if __name__ == "__main__":
    app.run(debug=True)
