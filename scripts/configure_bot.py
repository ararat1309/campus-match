"""Run locally: python3 scripts/configure_bot.py. Never prints the token."""

import getpass
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path


def main():
    token = getpass.getpass("Вставь токен BotFather (ввод скрыт): ").strip()
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token):
        sys.exit("Неверный формат токена. Ничего не сохранено.")
    try:
        request = urllib.request.Request(
            f"https://api.telegram.org/bot{token}/getMe",
            data=b"{}",
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=15) as response:
            result = json.load(response)
        if not result.get("ok") or not result["result"].get("is_bot"):
            raise ValueError("Invalid bot")
    except (urllib.error.URLError, ValueError, KeyError):
        sys.exit("Не удалось проверить токен через Telegram. Ничего не сохранено.")
    path = Path(__file__).resolve().parents[1] / ".env"
    lines = path.read_text().splitlines() if path.exists() else []
    lines = [line for line in lines if not line.startswith("CAMPUS_TELEGRAM_BOT_TOKEN=")]
    lines.append(f"CAMPUS_TELEGRAM_BOT_TOKEN={token}")
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as output:
        output.write("\n".join(lines) + "\n")
    path.chmod(0o600)
    print(f"Подключён @{result['result']['username']}. Токен сохранён только в локальном .env.")


if __name__ == "__main__":
    main()
