"""One Dua agent. Usage: python3 dua.py 3

Agent 3 recites agents/agent_03.txt. If that file has no Dua in it, the agent
recites the shared lines.txt instead. It then writes a report for the manager.
"""
import json
import sys
from pathlib import Path

# ---------------- SETTINGS ----------------
AGENTS = 11   # if you change this, also change the agent list in .github/workflows/dua.yml
REPEAT = 1    # how many times each Dua is recited per round
# ------------------------------------------

ROOT = Path(__file__).resolve().parent
REPORTS = ROOT / "reports"


def read_lines(path):
    """One Dua per line. Blank lines and lines starting with # are skipped."""
    if not path.exists():
        return []
    rows = (row.strip() for row in path.read_text(encoding="utf-8-sig").splitlines())
    return [row for row in rows if row and not row.startswith("#")]


def lines_for(agent):
    return read_lines(ROOT / "agents" / f"agent_{agent:02d}.txt") or read_lines(ROOT / "lines.txt")


def recite(agent):
    """Recite every Dua for this agent and return how many recitations were made."""
    count = 0
    for line in lines_for(agent):
        for _ in range(REPEAT):
            print(line, flush=True)
            count += 1
    return count


def main():
    agent = int(sys.argv[1])
    if not 1 <= agent <= AGENTS:
        print(f"Agent number must be 1 to {AGENTS}.")
        return 1
    print(f"Agent {agent}")
    count = recite(agent)
    if not count:
        print("No Dua added yet.")
    REPORTS.mkdir(exist_ok=True)
    report = REPORTS / f"agent_{agent:02d}.json"
    report.write_text(json.dumps({"agent": agent, "recited": count}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
