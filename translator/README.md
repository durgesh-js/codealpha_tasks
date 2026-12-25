# AI Language Translator

A web translator for seven languages, built with Flask and Google Gemini, with an interface made of live marbled ink.

![The translator with English and French selected, on a blue and violet marbled background](screenshots/main-interface.png)

## Overview

Type or paste text, choose a source and target language, and translate. The browser sends the request to a small Flask API, which prompts Gemini and returns the result. The API key stays on the server.

Each language has its own background colour and native script name. The two colours fold into each other where the source and target sides meet, and on translation the source letters flow through that seam and settle into the translated text.

Built as part of the CodeAlpha internship.

## Features

- Translation between English, French, Japanese, German, Spanish, Arabic and Tamil
- Right-to-left layout for Arabic, and dedicated fonts for Tamil, Japanese and Arabic
- Swap languages and texts in one step, copy the result, or clear both sides
- `Ctrl` + `Enter` (`Cmd` + `Enter` on macOS) to translate
- Clear messages for empty input, server errors, timeouts and an unreachable backend
- Stacked layout on narrow screens
- Keyboard support and reduced-motion support
- Plain two-colour background when WebGL2 is unavailable

## Screenshots

### English to French

![An English sentence about library opening hours translated into French](screenshots/french-translation.png)

### Right-to-left text

![The same sentence translated into Arabic, right-aligned](screenshots/arabic-translation.png)

<details>
<summary>More languages: Japanese, German, Spanish and Tamil</summary>

### Japanese

![The sentence translated into Japanese](screenshots/japanese-translation.png)

### German

![The sentence translated into German](screenshots/german-translation.png)

### Spanish

![The sentence translated into Spanish](screenshots/spanish-translation.png)

### Tamil

![The sentence translated into Tamil](screenshots/tamil-translation.png)

</details>

## Technology

| Technology | Purpose |
|---|---|
| HTML, CSS, JavaScript | Interface and interaction, with no framework or build step |
| WebGL2 | Marbled background and letter animation, written as custom shaders |
| Python, Flask | HTTP API and request validation |
| Flask-CORS | Lets the separately served frontend call the API |
| Google Gen AI SDK (`google-genai`) | Calls the `gemini-3.5-flash-lite` model |
| python-dotenv | Loads the API key from `.env` |

## Architecture

```mermaid
sequenceDiagram
    participant B as Browser (frontend/)
    participant F as Flask (backend/app.py)
    participant G as Gemini API
    B->>F: POST /translate (text, languages)
    F->>F: Validate input
    F->>G: Translation prompt (gemini_service.py)
    G-->>F: Translated text
    F-->>B: JSON response
    B->>B: Show the translation
```

## Project structure

```text
translator/
├── backend/
│   ├── app.py               # Flask routes and validation
│   └── gemini_service.py    # Gemini client and prompt
├── frontend/
│   ├── index.html
│   ├── style.css
│   ├── script.js            # Controls, API requests, error handling
│   ├── js/
│   │   ├── languages.js     # Language names, colours, direction
│   │   ├── marble.js        # Background shader
│   │   ├── letters.js       # Letter animation
│   │   └── stage.js         # Animation loop and timing
│   └── fonts/               # Self-hosted fonts and their licences
├── screenshots/
├── .env.example
└── requirements.txt
```

## Prerequisites

- Python 3.11 or newer (tested with 3.13)
- A [Gemini API key](https://aistudio.google.com/apikey)
- A current browser with WebGL2 for the full visual effect

## Setup (Windows PowerShell)

Clone the repository and move into the `translator` folder. All commands below run from there.

```powershell
git clone https://github.com/durgesh-js/codealpha_tasks.git
cd codealpha_tasks\translator
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

If PowerShell blocks the activation script, allow scripts for the current window and activate again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
```

### Configuration

Create a file named `.env` in the `translator` folder, using [.env.example](.env.example) as the template:

```powershell
notepad .env
```

```text
GEMINI_API_KEY=your_api_key_here
```

`.env` is listed in `.gitignore`. Never commit it.

## Running locally

Start the backend from the `translator` folder:

```powershell
python -m flask --app backend.app run
```

In a second PowerShell window, also in the `translator` folder, serve the frontend:

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory frontend
```

Open <http://127.0.0.1:8000>. The frontend expects the API at `http://127.0.0.1:5000`.

## API

### `POST /translate`

Send a JSON object with three non-empty strings.

| Field | Description |
|---|---|
| `text` | Text to translate |
| `source_language` | English language name, for example `English` |
| `target_language` | English language name, for example `French` |

```powershell
$body = @{
    text            = "The garden stays open until sunset."
    source_language = "English"
    target_language = "French"
} | ConvertTo-Json

Invoke-RestMethod -Uri http://127.0.0.1:5000/translate -Method Post -ContentType "application/json" -Body $body
```

Response, `200 OK`:

```json
{
  "original_text": "The garden stays open until sunset.",
  "source_language": "English",
  "status": "success",
  "target_language": "French",
  "translated_text": "Le jardin reste ouvert jusqu'au coucher du soleil."
}
```

| Status | When | Body |
|---|---|---|
| `400` | A field is missing, empty or not a string, the request is not sent as JSON, or the JSON is not an object | `{"error": "..."}` |
| `400` | The JSON body is malformed or empty | Flask's default HTML error page |
| `502` | Gemini request failed or returned nothing | `{"error": "..."}` |

### `GET /health`

Returns `{"message": "AI Language Translator API is running!", "status": "success"}`.

## Testing

The frontend was tested in Microsoft Edge on Windows with browser automation, mostly against a simulated API, plus live translations through Gemini. The automation scripts are not part of this repository.

| Area | Result |
|---|---|
| Functional checks: all seven languages, swap, copy, clear, errors, repeated clicks | 73 passed |
| Interrupted animations and layouts from 320 px to 2560 px wide | 15 passed |
| axe-core accessibility scan | No violations reported |
| Frame rate on a Windows PC with integrated AMD graphics | About 60 fps |

## Known limitations

- Thin pale lines in the background can pass behind headings and placeholders.
- The animated letters are skipped for text over 3,000 characters.
- This is a local development setup: CORS accepts any origin, and the API has no authentication, rate limiting or input length limit. Add these before deploying it.
- Text you translate is sent to Google's Gemini API.

## Font licences

Newsreader, Hanken Grotesk, Noto Serif Tamil, Amiri and Shippori Mincho are distributed under the SIL Open Font License. The licence texts are in [frontend/fonts/](frontend/fonts/).
