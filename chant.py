"""Supplication: recites every line in lines.txt each time it runs.

GitHub runs this every 30 minutes.
No AI and no extra packages are needed, so there is no usage limit to hit.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

# ---------------- SETTINGS ----------------
# This repo is public, so the Telegram details come from GitHub Secrets, never from this file.
# Without them the chant only appears in the GitHub log.
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
REPEAT = 1                # how many times each line is recited per round
# ------------------------------------------

LINES_FILE = Path(__file__).with_name("lines.txt")
MESSAGE_LIMIT = 4000      # Telegram allows 4096 characters per message


def load_lines(path=LINES_FILE):
    """One supplication per line. Blank lines and lines starting with # are skipped."""
    text = path.read_text(encoding="utf-8-sig")
    rows = (row.strip() for row in text.splitlines())
    return [row for row in rows if row and not row.startswith("#")]


def split_messages(lines, limit=MESSAGE_LIMIT):
    """Pack lines into as few messages as possible without cutting a line unless it is too long."""
    messages, current = [], ""
    for line in lines:
        while len(line) > limit:
            if current:
                messages.append(current)
                current = ""
            messages.append(line[:limit])
            line = line[limit:]
        joined = f"{current}\n\n{line}" if current else line
        if len(joined) > limit:
            messages.append(current)
            current = line
        else:
            current = joined
    if current:
        messages.append(current)
    return messages


def send(text):
    """Send one message, waiting and retrying if Telegram is busy."""
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    body = json.dumps({"chat_id": TELEGRAM_CHAT_ID, "text": text}).encode("utf-8")
    problem = ""
    for attempt in range(3):
        request = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}
        )
        wait = 3 * (attempt + 1)
        try:
            with urllib.request.urlopen(request, timeout=20):
                return
        except urllib.error.HTTPError as error:
            try:
                reply = json.loads(error.read())
            except ValueError:
                reply = {}
            problem = f"{error.code} {reply.get('description', '')}"
            if error.code == 429:
                wait = min(reply.get("parameters", {}).get("retry_after", wait), 60)
            elif error.code < 500:
                break  # wrong token or chat id: retrying cannot help
        except OSError as error:
            problem = type(error).__name__
        if attempt < 2:
            time.sleep(wait)
    raise RuntimeError(f"Telegram did not accept the message: {problem}")


def main():
    lines = load_lines()
    if not lines:
        print("lines.txt has no supplications yet. Nothing to chant.")
        return 0

    if bool(TELEGRAM_BOT_TOKEN) != bool(TELEGRAM_CHAT_ID):
        print("Fill in both TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, or neither.")
        return 1

    chant = [line for line in lines for _ in range(REPEAT)]
    print(f"Round {os.environ.get('GITHUB_RUN_NUMBER', 'test')}")
    for line in chant:
        print(line)

    if TELEGRAM_BOT_TOKEN:
        try:
            for message in split_messages(chant):
                send(message)
                time.sleep(1)
        except RuntimeError as error:
            print(error)
            return 1
        print("Sent to Telegram.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
