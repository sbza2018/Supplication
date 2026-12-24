"""One Dua agent. Usage: python3 dua.py 3

Agent 3 recites the file in agents/ that starts with 03. If that file has no Dua in it, the agent
recites the shared lines.txt, and if that is empty too, the family dua. It then writes a report for the manager.
"""
import json
import sys
from pathlib import Path

import family_dua

# ---------------- SETTINGS ----------------
MANAGER = "Sheikh Imam"
# If you change this list, also change .github/workflows/dua.yml and the file names in agents/
NAMES = [
    "Abdallah Zaher",
    "Abdallah Yusuf",
    "Abdallah Ibrahim",
    "Abdallah Musa",
    "Abdallah Umar",
    "Abdallah Ali",
    "Abdallah Hamza",
    "Abdallah Bilal",
    "Abdallah Khalid",
    "Abdallah Idris",
    "Abdallah Salman",
]
AGENTS = len(NAMES)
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


def name_of(agent):
    return NAMES[agent - 1]


def lines_for(agent):
    own = ROOT / "agents" / f"{agent:02d}_{name_of(agent).replace(' ', '_')}.txt"
    return read_lines(own) or read_lines(ROOT / "lines.txt") or [line for _, line in family_dua.own()]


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
    print(name_of(agent))
    count = recite(agent)
    if not count:
        print("No Dua added yet.")
    REPORTS.mkdir(exist_ok=True)
    report = REPORTS / f"agent_{agent:02d}.json"
    report.write_text(json.dumps({"agent": agent, "recited": count}), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
