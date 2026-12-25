
import os
from dotenv import load_dotenv
from google import genai

# Load environment variables from .env
load_dotenv()

# Get the API key
api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise ValueError("Gemini API key not found!")

# Create Gemini client
client = genai.Client(api_key=api_key)


def translate_text(text, source_language, target_language):
    """Translate text from one language to another."""

    prompt = f"""
    You are a professional multilingual translator.

    Translate the following text from {source_language}
    to {target_language}.

    Rules:
    - Preserve the original meaning.
    - Preserve the tone and intent.
    - Do not explain or summarize.
    - Return only the translated text.

    Text to translate:
    {text}
    """

    response = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt
    )

    return response.text.strip()
