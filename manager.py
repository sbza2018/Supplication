"""Sheikh Imam, the manager. Runs after the agents and checks every one of them.

If an agent failed or fell short, the manager recites that agent's Dua itself.
It then writes a summary and, if Telegram is set up, posts the round there.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

import dua

# This repo is public, so the Telegram details come from GitHub Secrets, never from this file.
# Without them the round only appears in the GitHub log.
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
MESSAGE_LIMIT = 4000      # Telegram allows 4096 characters per message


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


def reported(agent):
    """How many recitations the agent reported, or None if it left no usable report."""
    try:
        data = json.loads((dua.REPORTS / f"agent_{agent:02d}.json").read_text(encoding="utf-8"))
        return int(data["recited"]) if data["agent"] == agent else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def check(agent):
    """Return (status, recitations) for one agent, covering for it if needed."""
    expected = len(dua.lines_for(agent)) * dua.REPEAT
    done = reported(agent)
    if done == expected:
        return ("completed" if expected else "waiting for Dua"), done
    if not expected:
        return "did not report", 0
    print(f"{dua.name_of(agent)} fell short, {dua.MANAGER} is reciting for him")
    return f"covered by {dua.MANAGER}", dua.recite(agent)


def main():
    round_number = os.environ.get("GITHUB_RUN_NUMBER", "test")
    results = {agent: check(agent) for agent in range(1, dua.AGENTS + 1)}
    completed = sum(status == "completed" for status, _ in results.values())
    total = sum(count for _, count in results.values())
    headline = f"Round {round_number}: {completed} of {dua.AGENTS} agents completed, {total} recitations"

    table = [f"### {headline}", "", "| Agent | Status | Recitations |", "|---|---|---|"]
    table += [f"| {dua.name_of(agent)} | {status} | {count} |" for agent, (status, count) in results.items()]
    print("\n".join(table))
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as file:
            file.write("\n".join(table) + "\n")

    failed = any(status == "did not report" for status, _ in results.values())
    if bool(TELEGRAM_BOT_TOKEN) != bool(TELEGRAM_CHAT_ID):
        print("Fill in both TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, or neither.")
        return 1
    if TELEGRAM_BOT_TOKEN and total:
        # Agents may share the same Dua, so each one is posted once per round.
        unique = list(dict.fromkeys(line for agent in results for line in dua.lines_for(agent)))
        covered = [dua.name_of(a) for a, (status, _) in results.items() if status == f"covered by {dua.MANAGER}"]
        note = f"\n{dua.MANAGER} covered for {', '.join(covered)}" if covered else ""
        try:
            for message in split_messages(unique + [headline + note]):
                send(message)
                time.sleep(1)
        except RuntimeError as error:
            print(error)
            return 1
        print("Sent to Telegram.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
