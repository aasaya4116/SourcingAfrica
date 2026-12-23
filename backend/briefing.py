"""Generate the small, scheduled intelligence brief that is the product's home."""

import json
import logging
import os
from datetime import datetime, timezone

import anthropic

from backend.db import get_articles_since, get_recent_articles, save_briefing
from backend.dedup import collapse_duplicates
from backend.qa import _model, _strip_fence, _text

log = logging.getLogger(__name__)

BRIEFING_SYSTEM = """You are the senior editor of Sourcing Africa, a personal African business and technology intelligence brief.

Turn the supplied source material into a briefing that takes under five minutes to read. Select five distinct developments with durable strategic relevance. Prefer changes in markets, policy, infrastructure, company strategy, capital flows, and technology adoption over routine announcements.

Return ONLY valid JSON with this structure:
{
  "title": "Africa Brief — <Month Day>",
  "lede": "<one sentence naming the most important pattern>",
  "stories": [
    {
      "article_id": <integer from the source material>,
      "headline": "<plain-language headline, 12 words max>",
      "what_happened": "<one or two factual sentences>",
      "why_it_matters": "<one analytical sentence>",
      "watch": "<one short next signal to watch>"
    }
  ],
  "patterns": ["<cross-story pattern>", "<cross-story pattern>"],
  "watch_next": ["<specific thing to monitor>", "<specific thing to monitor>"]
}

Rules:
- Exactly five stories when at least five credible developments are available.
- Use only supplied facts; do not invent names, amounts, dates, or links.
- No more than two stories may point to the same article_id.
- Do not repeat the same development from multiple outlets.
- Make why_it_matters genuinely analytical, not a restatement.
- Keep the full response concise and mobile-friendly.
- No markdown and no text outside the JSON object."""


def _article_context(article: dict) -> str:
    summary = ""
    if article.get("summary_json"):
        try:
            parsed = json.loads(article["summary_json"])
            summary = " ".join(
                part for part in (
                    parsed.get("summary", ""),
                    parsed.get("so_what", ""),
                ) if part
            )
        except Exception:
            pass
    body = summary or (article.get("body") or "")[:2200]
    return (
        f"ID: {article['id']}\n"
        f"SOURCE: {article['source']}\n"
        f"DATE: {article['date'][:10]}\n"
        f"TITLE: {article['subject']}\n"
        f"CONTENT: {body}\n"
    )


def _normalise(payload: dict, article_map: dict[int, dict]) -> tuple[dict, list[int]]:
    stories = []
    article_ids = []
    per_article: dict[int, int] = {}
    for raw in payload.get("stories", [])[:5]:
        try:
            article_id = int(raw.get("article_id"))
        except (TypeError, ValueError):
            continue
        article = article_map.get(article_id)
        if not article or per_article.get(article_id, 0) >= 2:
            continue
        per_article[article_id] = per_article.get(article_id, 0) + 1
        article_ids.append(article_id)
        stories.append({
            "article_id": article_id,
            "headline": str(raw.get("headline") or article["subject"])[:180],
            "what_happened": str(raw.get("what_happened") or "")[:700],
            "why_it_matters": str(raw.get("why_it_matters") or "")[:500],
            "watch": str(raw.get("watch") or "")[:300],
            "source": article["source"],
            "date": article["date"][:10],
            "url": article.get("url") or (
                article.get("message_id") if str(article.get("message_id", "")).startswith("http") else None
            ),
        })

    now = datetime.now(timezone.utc)
    today = f"{now.strftime('%b')} {now.day}"
    result = {
        "title": str(payload.get("title") or f"Africa Brief — {today}")[:120],
        "lede": str(payload.get("lede") or "Five developments worth your attention.")[:500],
        "stories": stories,
        "patterns": [str(x)[:400] for x in payload.get("patterns", [])[:3]],
        "watch_next": [str(x)[:400] for x in payload.get("watch_next", [])[:3]],
    }
    return result, article_ids


def generate_briefing(days: int = 7) -> dict:
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        raise RuntimeError("ANTHROPIC_API_KEY not set")

    articles = get_articles_since(days, limit=100) or get_recent_articles(limit=60)
    articles = collapse_duplicates(articles)
    if len(articles) < 3:
        raise RuntimeError("Not enough recent source material to create a briefing")

    candidates = articles[:45]
    context = "\n---\n".join(_article_context(article) for article in candidates)
    client = anthropic.Anthropic(api_key=api_key)
    msg = client.messages.create(
        model=_model(),
        max_tokens=2600,
        system=BRIEFING_SYSTEM,
        messages=[{"role": "user", "content": f"SOURCE MATERIAL\n\n{context}"}],
    )
    raw = _strip_fence(_text(msg))
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        log.error("Briefing JSON parse failed: %s", raw[:500])
        raise RuntimeError("The model returned an invalid briefing") from exc

    normalised, article_ids = _normalise(payload, {a["id"]: a for a in candidates})
    if len(normalised["stories"]) < 3:
        raise RuntimeError("The model did not select enough valid stories")
    return save_briefing(normalised, article_ids)
