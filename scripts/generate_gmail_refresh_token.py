"""Create the read-only Gmail refresh token used by the scheduled briefing job.

Usage: python scripts/generate_gmail_refresh_token.py path/to/client_secret.json
"""

import json
import sys

from google_auth_oauthlib.flow import InstalledAppFlow


if len(sys.argv) != 2:
    raise SystemExit("Usage: python scripts/generate_gmail_refresh_token.py path/to/client_secret.json")

path = sys.argv[1]
flow = InstalledAppFlow.from_client_secrets_file(
    path,
    scopes=["https://www.googleapis.com/auth/gmail.readonly"],
)
credentials = flow.run_local_server(port=0, access_type="offline", prompt="consent")

with open(path, encoding="utf-8") as source:
    client_config = json.load(source)
    client = client_config.get("installed") or client_config.get("web")

if not client:
    raise SystemExit("The client secret file has no 'installed' or 'web' OAuth client.")

if not credentials.refresh_token:
    raise SystemExit("Google did not return a refresh token. Revoke the prior grant and try again.")

print(f"GMAIL_CLIENT_ID={client['client_id']}")
print(f"GMAIL_CLIENT_SECRET={client['client_secret']}")
print(f"GMAIL_REFRESH_TOKEN={credentials.refresh_token}")
