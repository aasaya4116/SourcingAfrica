# SourcingAfrica — African Tech Intelligence Pipeline

An automated intelligence system that turns trusted African business and technology newsletters plus open-web reporting into a concise scheduled briefing. The installed PWA delivers each edition as an iPhone notification, with the feed and Q&A available as secondary tools.

---

## The Problem

African tech ecosystems — from Lagos to Nairobi to Cairo — generate significant signal, but that signal is fragmented across dozens of publications with no centralized, intelligent aggregation layer. Staying current requires manual effort that doesn't scale.

---

## Architecture

```
Gmail newsletters + RSS + GDELT  →  Supabase  →  Claude briefing  →  iOS Web Push + PWA
```

**Stage 1 — Ingestor** (`ingestor/ingestor.py`)
Reads Semafor Africa, Bloomberg Africa, and Tech Safari from Gmail using read-only OAuth, then supplements them with curated RSS feeds and GDELT. Deduplicates and stores source material in Supabase.

**Stage 2 — Enrichment** (`backend/qa.py`)
Claude summarises source material and generates a five-development intelligence briefing with cross-story patterns, why-it-matters analysis, and signals to watch.

**Stage 3 — Serve** (`worker/index.js` + `frontend/`)
A Cloudflare Worker serves the briefing-first PWA and API. GitHub Actions runs the heavier Python ingestion and briefing cycle three times a week, then sends standards-based Web Push notifications. On iPhone, install the PWA to the Home Screen and enable notifications from inside the app. Every data endpoint sits behind Supabase Auth.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Ingestion | Gmail API · feedparser · GDELT DOC 2.0 API |
| Database | Supabase PostgreSQL (`psycopg2`) |
| AI Analysis | Anthropic Claude API |
| Backend | Cloudflare Workers · Supabase REST |
| Frontend | PWA — HTML · CSS · JavaScript |
| Infrastructure | Cloudflare Workers · GitHub Actions |

---

## Key Features

- Automated polling of RSS + GDELT with URL-based deduplication
- Read-only ingestion from Semafor Africa, Bloomberg Africa, and Tech Safari newsletters
- Monday/Wednesday/Friday briefing generation with configurable time zone
- iOS Home Screen Web Push notifications that deep-link to the latest brief
- Per-article Claude summaries, takeaways, and ADE-framework tagging
- Country/topic tagging (free from GDELT metadata where available)
- Claude-curated daily top 5, plus Q&A over the archive with live web search
- Headline relevance filtering on GDELT, so syndicated wire noise stays out of the feed
- Every story links back to the outlet that reported it
- Magic-link sign-in with a tester allowlist and per-user rate limits

---

## Setup

**Prerequisites:** Python 3, Anthropic API key, a Supabase project

```bash
git clone https://github.com/aasaya4116/SourcingAfrica.git
cd SourcingAfrica

uv venv && uv pip install -r requirements.txt

cp .env.example .env
# Fill in ANTHROPIC_API_KEY, DATABASE_URL, and the Supabase auth vars

# Run the legacy Python API locally if needed.
uvicorn backend.app:app --reload

# Run the Cloudflare app locally.
npm install
npm run dev
```

For local Worker development, add secrets with `wrangler secret put` or use a
gitignored `.dev.vars` file. Never commit the Supabase service-role key.

Edit `config.json` to add/remove RSS feeds or tune the GDELT queries. Dead feeds
fail gracefully per-source; a *malformed* GDELT query raises, because a query
that can never succeed is a bug rather than a bad cycle.

**Useful env flags**

| Var | Effect |
|---|---|
| `AUTH_DISABLED=1` | Skip sign-in. Local development only. |
| `RUN_INGESTOR=0` | Don't schedule ingestion in this process. |
| `ENRICH_ON_INGEST=0` | Ingest without model calls; the capped startup backfill catches up. |
| `ASK_LIMIT_PER_HOUR` | Per-user question ceiling (default 30). |

**Maintenance**

```bash
python scripts/prune_offtopic.py           # dry run
python scripts/prune_offtopic.py --apply   # remove off-topic GDELT headlines
```

### Deploy free to Cloudflare

1. In the correct Supabase project, run `supabase/migrations/001_cloudflare.sql`
   once in the SQL editor.
2. Create a Cloudflare API token with Workers Scripts edit access. Add it and
   the account ID to GitHub as `CLOUDFLARE_API_TOKEN` and
   `CLOUDFLARE_ACCOUNT_ID`.
3. Add these Worker secrets with `wrangler secret put`: `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`,
   `ALLOWED_EMAILS`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and
   `VAPID_SUBJECT`.
4. Add the scheduled-job secrets listed in `.github/workflows/scheduled-brief.yml`
   to GitHub Actions. Pushes to `main` deploy the Worker; the schedule runs at
   7:30 AM Eastern every Monday, Wednesday, and Friday.

Cloudflare serves the app and API. GitHub's runner performs Gmail/RSS ingestion,
brief generation, and Web Push delivery. All persistence stays in Supabase.

### Enable iPhone notifications

1. Open the deployed site in Safari and choose **Share → Add to Home Screen**.
2. Open Sourcing Africa from its Home Screen icon and sign in.
3. Tap **Enable notifications** on the Brief tab and allow the iOS prompt.

Generate VAPID values once with `python scripts/generate_vapid_keys.py`, then
store them in Cloudflare and GitHub Actions.
Never commit the private key. If Gmail OAuth needs to be reconnected, run
`python scripts/generate_gmail_refresh_token.py path/to/client_secret.json`.

---

## Why I Built This

Built to solve a personal research problem — staying current on African tech ecosystems without manual aggregation. The ADE framework (Automation, Discovery, Emergence) emerged from thinking about how intelligence pipelines should progressively surface signal from noise.
