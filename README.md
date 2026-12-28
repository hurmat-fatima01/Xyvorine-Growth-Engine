# Xyvorine Growth Engine

A platform that helps small businesses discover, understand and pursue government contracts and grants.

## Architecture

```
client/      React (Vite) + Tailwind CSS         http://localhost:5180
server/      Node.js + Express REST API           http://localhost:5050
ai-service/  Python + FastAPI (AI and retrieval)  http://localhost:8000
```

- The client talks only to the Express API.
- The Express API owns authentication, user data and government data sync, and calls the AI service over an internal, key-protected HTTP interface.
- The AI service holds the Gemini API key. It is never exposed to the client.
- MongoDB Atlas stores application data and vector embeddings.

## Requirements

- Node.js 22.9 or later
- Python 3.12 or later
- A MongoDB Atlas cluster
- A Google Gemini API key

## Setup

1. Install JavaScript dependencies:

   ```bash
   npm run install:all
   ```

2. Create the Python virtual environment:

   ```bash
   cd ai-service
   python -m venv .venv          # on Windows you can use: py -m venv .venv
   .venv/Scripts/pip install -r requirements-dev.txt   # macOS/Linux: .venv/bin/pip
   ```

3. Create environment files from the examples and fill in the values:

   ```
   client/.env.example      -> client/.env
   server/.env.example      -> server/.env
   ai-service/.env.example  -> ai-service/.env
   ```

   `AI_SERVICE_KEY` in `server/.env` and `INTERNAL_API_KEY` in `ai-service/.env` must be the same value, and both files use the same `MONGODB_URI`. Generate a key with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

## Running

Start all three services:

```bash
npm run dev
```

| Check           | URL                                    |
| --------------- | -------------------------------------- |
| Web app         | http://localhost:5180                  |
| API liveness    | http://localhost:5050/api/health       |
| API readiness   | http://localhost:5050/api/health/ready |
| AI service docs | http://localhost:8000/docs             |

The readiness endpoint returns `200` only when MongoDB is connected and the AI service accepts the internal key.

## Government data

Opportunities are copied into MongoDB on a schedule; searches never call the government APIs directly.

| Source     | Data                         | Schedule       | Requirement                    |
| ---------- | ---------------------------- | -------------- | ------------------------------ |
| Grants.gov | Posted and forecasted grants | Every 6 hours  | None                           |
| SAM.gov    | Federal contract notices     | Every 24 hours | `SAM_API_KEY` in `server/.env` |

The scheduler starts with the API when `SYNC_ENABLED=true`. Grants.gov syncs also fetch full details (description, eligibility, documents) for each opportunity.

SAM.gov requests count against the key's daily quota (`SAM_DAILY_REQUEST_LIMIT`, about 10 for a personal key). Each sync reads at most `SAM_MAX_PAGES_PER_SYNC` pages of 1,000 notices: first everything posted since the previous sync, then older notices within `SAM_SYNC_LOOKBACK_DAYS`, continuing from where the last run stopped. A new installation therefore takes a few days to cover the full window. The remaining quota is used to fetch contract descriptions when an opportunity is opened.

Run a sync manually:

```bash
npm run sync --prefix server -- grants_gov
npm run sync --prefix server -- sam_gov
```

Grant a user admin access (required for `/api/admin` endpoints):

```bash
npm run set-role --prefix server -- user@example.com admin
```

## AI analysis and assistant

Each opportunity page offers an AI analysis (summary, key dates, requirements, required documents, eligibility and next steps) and an assistant for questions about the opportunity. Both answer only from the listing and its attached documents, and every statement links to the passage it came from.

How it works:

1. The API sends the opportunity to the AI service the first time someone analyzes it or asks about it.
2. The AI service downloads the attachments (PDF, Word, HTML and plain text; up to 10 per opportunity, 20 MB each), extracts the text, splits it into overlapping sections and embeds them with `gemini-embedding-001`. When the same document is attached in two formats, only one copy is kept.
3. Sections and their embeddings are stored in the `document_chunks` collection, which has an Atlas Vector Search index (`chunk_embeddings`, created automatically on startup).
4. Questions retrieve the most relevant sections with vector search, and the model (`GEMINI_CHAT_MODEL`) answers from those sections with numbered citations. Small opportunities are answered from all of their text.

Documents are downloaded only from public hosts; links that resolve to private or internal addresses are refused. Scanned PDFs without a text layer, spreadsheets and archives are listed as not read.

An analysis is generated once per opportunity and shared by all users; **Regenerate** replaces it. Conversations are private to each user. Every AI call is recorded in the `aiusages` collection with token counts, and AI requests are limited to 60 per user per hour.

## Quality checks

```bash
npm run lint                              # client and server
npm test                                  # server tests (uses the xyvorine_test database)
cd ai-service && .venv/Scripts/pytest     # AI service tests
cd ai-service && .venv/Scripts/ruff check .
```

## API conventions

- Successful responses: `{ "data": ... }`
- Errors: `{ "error": { "code", "message", "details?", "requestId" } }`
- Every response carries an `X-Request-Id` header. The API forwards it to the AI service so a request can be traced across both services.
