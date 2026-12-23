"""Standards-based Web Push delivery for the installed iOS PWA."""

import json
import logging
import os

from pywebpush import WebPushException, webpush

from backend.db import deactivate_push_subscription, get_active_push_subscriptions

log = logging.getLogger(__name__)


def push_configured() -> bool:
    return bool(os.environ.get("VAPID_PUBLIC_KEY") and os.environ.get("VAPID_PRIVATE_KEY"))


def send_briefing_push(briefing: dict) -> dict:
    if not push_configured():
        log.warning("Push skipped: VAPID keys are not configured")
        return {"sent": 0, "failed": 0, "configured": False}

    message = json.dumps({
        "title": briefing.get("title") or "Your Africa Brief is ready",
        "body": briefing.get("lede") or "Five developments worth your attention.",
        "url": "/?brief=latest",
        "tag": "sourcing-africa-brief",
    })
    sent = 0
    failed = 0
    for row in get_active_push_subscriptions():
        try:
            webpush(
                subscription_info=row["subscription"],
                data=message,
                vapid_private_key=os.environ["VAPID_PRIVATE_KEY"],
                vapid_claims={"sub": os.environ.get("VAPID_SUBJECT", "mailto:admin@example.com")},
                ttl=86400,
            )
            sent += 1
        except WebPushException as exc:
            failed += 1
            status = getattr(exc, "status_code", None)
            if status in (404, 410):
                deactivate_push_subscription(row["endpoint"])
            log.warning("Push failed (%s): %s", status or "unknown", exc)
    return {"sent": sent, "failed": failed, "configured": True}
