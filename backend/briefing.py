"""Generate the small, scheduled intelligence brief that is the product's home."""

import json
import logging
import os
import re
from datetime import datetime, timezone

import anthropic

from backend.db import get_articles_since, get_recent_articles, save_briefing
from backend.dedup import collapse_duplicates
from backend.qa import _model, _strip_fence, _text

log = logging.getLogger(__name__)

SIGNAL_TERMS = (
    "acqui", "bank", "billion", "capital", "cloud", "deal", "digital",
    "fintech", "fund", "invest", "market", "million", "policy", "regulat",
    "startup", "telecom", "trade",
)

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


def _plain_text(value: str) -> str:
    """Turn feed HTML into a compact extract without another model call."""
    value = re.sub(r"<[^>]+>", " ", value or "")
    return re.sub(r"\s+", " ", value).strip()


def _extract(value: str, limit: int = 360) -> str:
    text = _plain_text(value)
    if not text:
        return "Open the original report for the full details."
    sentences = re.split(r"(?<=[.!?])\s+", text)
    result = " ".join(sentences[:2]).strip()
    if len(result) <= limit:
        return result
    return result[: limit - 1].rsplit(" ", 1)[0] + "…"


def _angle(title: str) -> tuple[str, str, str]:
    lower = title.lower()
    if any(word in lower for word in ("fund", "rais", "invest", "capital", "acqui", "deal")):
        return (
            "Capital is moving toward this part of the market.",
            "Watch how the money is deployed and whether competitors follow.",
            "Capital is concentrating around proven African businesses.",
        )
    if any(word in lower for word in ("regulat", "policy", "tax", "law", "government", "central bank")):
        return (
            "The policy shift could change operating costs and market access.",
            "Watch implementation dates and how affected companies respond.",
            "Policy decisions are reshaping the operating environment.",
        )
    if any(word in lower for word in ("telecom", "cloud", "data", "energy", "power", "infrastructure")):
        return (
            "Infrastructure changes can unlock adoption across several sectors.",
            "Watch pricing, coverage, and real customer uptake.",
            "Infrastructure remains a key constraint—and opportunity.",
        )
    return (
        "This is a useful signal about where African business demand is moving.",
        "Watch for measurable customer, revenue, or market-share impact.",
        "Execution and adoption will separate durable shifts from headlines.",
    )


def _free_payload(articles: list[dict]) -> dict:
    """Create a useful five-story brief with no paid AI dependency."""
    ranked = sorted(
        articles,
        key=lambda article: (
            sum(term in article["subject"].lower() for term in SIGNAL_TERMS),
            article.get("date") or "",
        ),
        reverse=True,
    )
    selected = []
    used_sources = set()
    for article in ranked:
        if article["source"] not in used_sources:
            selected.append(article)
            used_sources.add(article["source"])
        if len(selected) == 5:
            break
    if len(selected) < 5:
        remaining = [article for article in ranked if article not in selected]
        selected.extend(remaining[: 5 - len(selected)])

    patterns = []
    stories = []
    for article in selected:
        why, watch, pattern = _angle(article["subject"])
        if pattern not in patterns:
            patterns.append(pattern)
        stories.append({
            "article_id": article["id"],
            "headline": article["subject"],
            "what_happened": _extract(article.get("body") or ""),
            "why_it_matters": why,
            "watch": watch,
        })

    now = datetime.now(timezone.utc)
    return {
        "title": f"Africa Brief — {now.strftime('%b')} {now.day}",
        "lede": "Five business and technology developments worth your attention.",
        "stories": stories,
        "patterns": patterns[:3],
        "watch_next": [story["watch"] for story in stories[:3]],
    }


def _ai_payload(candidates: list[dict], api_key: str) -> dict:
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
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        log.error("Briefing JSON parse failed: %s", raw[:500])
        raise RuntimeError("The model returned an invalid briefing") from exc


def generate_briefing(days: int = 7) -> dict:
    api_key = os.environ.get("ANTHROPIC_API_KEY")

    articles = get_articles_since(days, limit=100) or get_recent_articles(limit=60)
    articles = collapse_duplicates(articles)
    if len(articles) < 3:
        raise RuntimeError("Not enough recent source material to create a briefing")

    candidates = articles[:45]
    use_ai = os.environ.get("USE_AI_BRIEFING", "0").lower() in {"1", "true", "yes"}
    if use_ai and api_key:
        try:
            payload = _ai_payload(candidates, api_key)
        except Exception as exc:
            log.warning("AI briefing unavailable; using the free briefing: %s", exc)
            payload = _free_payload(candidates)
    else:
        payload = _free_payload(candidates)

    normalised, article_ids = _normalise(payload, {a["id"]: a for a in candidates})
    if len(normalised["stories"]) < 3:
        raise RuntimeError("The briefing did not select enough valid stories")
    return save_briefing(normalised, article_ids)
