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

**Stage 3 — Serve** (`backend/app.py` + `frontend/`)
A FastAPI backend serves the briefing-first PWA and sends standards-based Web Push notifications on a configurable schedule. On iPhone, install the PWA to the Home Screen and enable notifications from inside the app. Every data endpoint sits behind Supabase Auth.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Ingestion | Gmail API · feedparser · GDELT DOC 2.0 API |
| Database | Supabase PostgreSQL (`psycopg2`) |
| AI Analysis | Anthropic Claude API |
| Backend | FastAPI · uvicorn · APScheduler |
| Frontend | PWA — HTML · CSS · JavaScript |
| Infrastructure | Docker · Railway |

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

# Run the API + PWA. The ingestor runs inside it on a schedule.
uvicorn backend.app:app --reload
```

For local work without setting up sign-in, run with `AUTH_DISABLED=1`. The app
refuses to start unauthenticated any other way — an open deployment holding an
Anthropic key is the one failure mode worth making impossible.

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

### Deploy free (Render + GitHub Actions)

Create a Render Blueprint from this repository's `render.yaml` and select its
Free web-service plan. Add the required database, Anthropic, Supabase Auth,
Gmail OAuth, and VAPID values listed in `.env.example`. The free service can
sleep between visits; Supabase remains the durable store.

In GitHub Actions secrets, add `BRIEFING_URL` with the Render service URL and
`CRON_SECRET` with the same generated value stored by Render. The checked-in
workflow wakes the service at 7:30 AM Eastern every Monday, Wednesday, and
Friday, runs ingestion, generates the brief, and sends Web Push notifications.

All persistence lives in Supabase — nothing is written to the container filesystem.

### Enable iPhone notifications

1. Open the deployed site in Safari and choose **Share → Add to Home Screen**.
2. Open Sourcing Africa from its Home Screen icon and sign in.
3. Tap **Enable notifications** on the Brief tab and allow the iOS prompt.

Generate Railway-ready VAPID values once with
`python scripts/generate_vapid_keys.py`, then store both values in Railway.
Never commit the private key. If Gmail OAuth needs to be reconnected, run
`python scripts/generate_gmail_refresh_token.py path/to/client_secret.json`.

---

## Why I Built This

Built to solve a personal research problem — staying current on African tech ecosystems without manual aggregation. The ADE framework (Automation, Discovery, Emergence) emerged from thinking about how intelligence pipelines should progressively surface signal from noise.
