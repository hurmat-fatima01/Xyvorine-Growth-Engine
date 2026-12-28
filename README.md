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

## Matching and action plans

**Match my business** on the opportunities page ranks listings by how well they fit the business profile and labels each one Strong, Possible or Weak, with the reasons behind it. Typing a query searches by meaning as well as by keyword, so listings that describe the same work in different words are found too.

How matching works:

1. Every open and forecasted listing is embedded with `gemini-embedding-001` (title, agency, categories, NAICS, set-aside, eligible applicants, description and eligibility). The scheduler embeds new and changed listings after each sync; the vectors live on the `opportunities` documents with an Atlas Vector Search index (`opportunity_embeddings`, created automatically).
2. The business profile is embedded the same way, and vector search returns the closest listings.
3. Similarity is converted to a relevance score: how far the listing stands above the profile's similarity to a random sample of listings of the same type. Grants and contracts are compared separately because their texts are written very differently, and each type has its own thresholds for Strong and Possible. The sample is stored in the `relevancebaselines` collection, loaded when the API starts and re-sampled in the background every six hours, so ranking is available soon after a restart.
4. Rule checks adjust the level and explain it: matching NAICS codes, small business and socioeconomic set-asides against the profile's certifications, grant applicant types, and place of performance. A listing restricted to a program the business does not hold, or a grant not open to businesses, is always Weak.

When embeddings are unavailable, matching falls back to keyword search on the profile's terms with the same rule checks.

Each opportunity page also has:

- **How you fit**: the rule checks instantly, and an AI fit check that compares the profile with the listing and its documents, listing strengths, gaps and what to confirm, with citations. The check is saved per user and marked out of date when the profile changes.
- **Action plan**: AI-suggested tasks from eligibility through submission, with due dates counted back from the deadline. Tasks can be completed, edited, deleted or added by hand. Regenerating keeps completed tasks and tasks the user wrote.

Match levels and fit checks are guidance based on the profile, not an eligibility decision or a prediction of success.

Embed listings manually (for example after restoring a database):

```bash
npm run embed --prefix server            # new and changed listings
npm run embed --prefix server -- --all   # every listing
```

SAM.gov posts a new notice each time a solicitation is reissued or moves to its next stage, so one solicitation number can have several notices. Profile matches and recommendations show only the latest notice for each solicitation number; keyword search lists every notice, as SAM.gov does.

## Saved opportunities and dashboard

The bookmark on any listing saves it. The **Saved** page lists saved listings by deadline (or by date saved), and shows for each one the fit check result, whether an AI analysis exists and the action plan's progress, with links straight to those sections of the opportunity page. Removing a listing from saved keeps its action plan.

The **dashboard** shows:

- Counts of saved listings, action plans, pending tasks and overdue tasks
- Recommended listings: the closest open matches for the business profile, excluding Weak matches. Ranking is cached per user for ten minutes and recomputed as soon as the profile changes.
- Saved listings, nearest deadline first
- Pending tasks across all plans, soonest due first; they can be ticked off from the dashboard. Tasks for listings that have closed are left out.
- Recently updated action plans with their progress and next task
- Recent AI analyses: listings the user analyzed, checked for fit, planned or asked the assistant about
- Recent searches and the business profile summary

The summary comes from `GET /api/dashboard`; recommendations come from `GET /api/dashboard/recommendations` so a slow ranking never holds up the rest of the page.

## Administration

Admins see an **Admin** link in the navigation (grant the role with `npm run set-role`, above). The admin area has five views:

- **Overview**: users (new and signed in during the period), AI requests and tokens, errors, AI requests per day, platform activity (searches, saves, completed tasks) and a feed of sign-ups, admin actions and sync runs.
- **Users**: search and filter users, with each user's business, saved listings and AI requests over the last 30 days. Admins can grant or remove admin access and disable or enable accounts. A disabled account is signed out immediately and cannot sign in. Admins cannot change their own account, so the platform always keeps at least one admin.
- **AI usage**: requests, failures, tokens and average time by operation and model, tokens per day and the heaviest users. Token counts are those Gemini reports; the embeddings API reports calls but not tokens. Costs are not estimated because they depend on the API key's pricing tier.
- **Data and sync**: listing counts by type and status, embedding coverage, cached analyses, sync sources with a **Run sync now** button, today's SAM.gov request quota and recent sync runs.
- **Errors**: server errors (5xx responses, kept for 30 days with their request ID and stack trace), failed AI requests and failed syncs.

Role changes, enabling or disabling accounts and manual syncs are recorded with the admin who made them and appear in the overview's activity feed.

## Quality checks

```bash
npm run lint                              # client and server
npm test                                  # server and client tests
cd ai-service && .venv/Scripts/pytest     # AI service tests
cd ai-service && .venv/Scripts/ruff check .
```

Server tests use the `xyvorine_test` database on the cluster in `MONGODB_URI`; without a database configured, the suites that need one are skipped. Client tests run with Vitest in jsdom (`npm run test:watch --prefix client` while developing).

The CI workflow (`.github/workflows/ci.yml`) runs lint, formatting checks and tests for all three projects and builds the client. Database-backed server tests run in CI when the repository has a `TEST_MONGODB_URI` secret pointing at a test database.

## Deployment

Production runs as two containers:

| Image                   | Contents                                                    | Port |
| ----------------------- | ----------------------------------------------------------- | ---- |
| `Dockerfile`            | Express API, also serving the built web app from one origin | 5050 |
| `ai-service/Dockerfile` | AI service; keep it private, reachable only from the API    | 8000 |

Serving the web app from the API keeps the session cookie first-party, so `COOKIE_SAME_SITE=lax` works and no CORS setup is needed. Fingerprinted files under `/assets` are cached for a year; `index.html` is revalidated on every load, so a deployment reaches open tabs the next time they navigate. A tab still holding an old page that tries to load a page bundle removed by a deployment is offered a reload.

To try the production images locally with the existing `.env` files:

```bash
docker compose up --build     # then open http://localhost:5050
```

On a hosting platform:

1. Host both containers in the same region as the Atlas cluster. Every page makes several database round trips, and loading the matching baseline reads about 1.5 MB, so distance to the database dominates response times.
2. Set the variables from `server/.env.example` and `ai-service/.env.example` in the platform's secret settings, with `NODE_ENV=production`, `ENVIRONMENT=production`, `CLIENT_ORIGIN` set to the public URL and `AI_SERVICE_URL` set to the AI service's private address. The image sets `CLIENT_DIST_DIR`.
3. Serve over HTTPS. In production the session cookie is `Secure`, and the API trusts one reverse proxy (the platform's load balancer) for client addresses used in rate limiting.
4. Run only one API instance while the sync scheduler is enabled; the scheduler runs in-process. To scale out, set `SYNC_ENABLED=false` on all but one instance.
5. Indexes are not built automatically in production. Create them on the first deployment and after releases that change them:

   ```bash
   npm run db:indexes --prefix server       # or in the container: npm run db:indexes
   ```

6. Point the platform's health check at `/api/health` (liveness) and use `/api/health/ready` to confirm the database and AI service are reachable.

If the web app is hosted separately from the API, build it with `VITE_API_BASE_URL` set to the API's URL, set `CLIENT_ORIGIN` to the web app's URL and `COOKIE_SAME_SITE=none`.

## API conventions

- Successful responses: `{ "data": ... }`
- Errors: `{ "error": { "code", "message", "details?", "requestId" } }`
- Every response carries an `X-Request-Id` header. The API forwards it to the AI service so a request can be traced across both services.
- A `401` from any endpoint other than `/api/auth/*` means the session has ended (expired, signed out elsewhere or account disabled); the web app returns to the sign-in page and back to the same page afterwards.
