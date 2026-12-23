"""One stateless briefing run for GitHub Actions.

Cloudflare serves the app; this job does the heavier Python/Gmail work on a
free GitHub runner and persists every result in Supabase.
"""

import logging
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from backend.briefing import generate_briefing
from backend.db import init_db, set_meta
from backend.push import send_briefing_push
from ingestor.ingestor import run_ingestor


logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


def main():
    init_db()
    run_ingestor()
    briefing = generate_briefing()
    delivery = send_briefing_push(briefing)
    set_meta("last_briefing_delivery", str(delivery))
    logging.info("Briefing %s delivered: %s", briefing["id"], delivery)


if __name__ == "__main__":
    main()
