# OpenClaw Local Assistant

OpenClaw is a local chat interface with optional Ollama or OpenAI responses and a small scheduled-job demonstration. Scheduled jobs run in dry-run mode and write a local log entry. The current repository does not automate a browser or interact with social media.

## What works

- The Express server serves the chat UI and JSON API on `127.0.0.1`.
- Chat requests use Ollama by default, or OpenAI when selected and configured.
- The `trending` and `hashtag` demo prompts produce a preview. A separate `approve` message saves a scheduled dry-run job.
- The scheduler reloads saved jobs from SQLite on startup and records dry-run results.
- API input, schedule, and log-limit values are validated. The UI reports network and provider errors.

## Current limits

- The trending and hashtag prompts are fixed examples. They do not collect current content.
- No browser automation, posting, or commenting is implemented. Those actions require an authorized integration and credentials; the application will not claim that a simulated run performed them.
- An unapproved preview is held in memory and is cleared when the server restarts.
- The API has no user accounts. Keep the server bound to loopback; do not expose this prototype to a network.
- The local LLM must already be installed and running. The setup prompt does not install software.

## Requirements

- Node.js 20 or later. The app uses `better-sqlite3`; Node.js 22 or later can use the built-in SQLite fallback when the native binding is unavailable.
- Either a local Ollama installation and model, or an OpenAI API key

## Run locally

```powershell
Copy-Item .env.example .env
npm install
npm start
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). SQLite data is created in `data/app.db`. Keep `.env` private.

With the default `OPENCLAW_LLM_PROVIDER=auto`, OpenClaw uses OpenAI when `OPENAI_API_KEY` is set and otherwise tries Ollama. To choose explicitly, set `OPENCLAW_LLM_PROVIDER` to `openai` or `ollama`. `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, and `OPENAI_MODEL` are optional.

## Tests

```powershell
npm test
```

The tests use an in-memory SQLite database and do not contact Ollama, OpenAI, a browser, or a social platform.

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Server and configured provider status |
| `POST` | `/chat` | Chat, preview a demo job, approve it, or cancel it |
| `GET` | `/agents` | List saved job metadata |
| `GET` | `/logs?limit=100` | Read up to 1,000 recent dry-run log entries |

The chat request body is `{"message":"hello"}`. Direct job creation and API-key mutation endpoints are not exposed.

## Configuration

Copy `.env.example` to `.env` and set only the values needed for your chosen provider. A local Ollama server is the default. OpenAI requests leave the machine and may incur account usage; they are sent only when an OpenAI key is configured and the selected provider uses OpenAI.

## License

ISC
