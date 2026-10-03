"""Set the bot menu only after deploying a working HTTPS Mini App."""

import argparse
import json
import sys
import urllib.error
import urllib.request
from urllib.parse import urlparse

from campus.config import Settings

parser = argparse.ArgumentParser()
parser.add_argument("url", help="Deployed HTTPS Mini App URL")
args = parser.parse_args()
url = urlparse(args.url)
if url.scheme != "https" or not url.hostname or url.username or url.password or url.fragment:
    sys.exit("Use a public HTTPS URL without credentials or fragment.")
token = Settings().telegram_bot_token.get_secret_value()
if not token:
    sys.exit("Run scripts/configure_bot.py first.")
payload = {"menu_button": {"type": "web_app", "text": "Открыть MSMA", "web_app": {"url": args.url}}}
try:
    request = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/setChatMenuButton",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        result = json.load(response)
    if not result.get("ok"):
        raise ValueError("Rejected")
except (urllib.error.URLError, ValueError):
    sys.exit("Telegram did not confirm the menu update.")
print("Кнопка «Открыть MSMA» настроена.")
