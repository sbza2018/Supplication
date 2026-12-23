"""Sheikh Imam's prayer watch. He is the manager of the 11 agents.

python3 prayer.py run
    Wait for the next prayer and have the azan recited at its exact time. The 12
    take turns with the azan: Sheikh Imam first, then the 11 agents in order.
    Everyone prays his own sunnah and nafl. Sheikh Imam leads every fard and the
    agents follow him line by line. Then he checks everyone and writes the log.
python3 prayer.py agent 3 fajr FILE
    One agent prays and writes its report to FILE. Started by "run", which also
    feeds it the Imam's words during the fard.
"""
import csv
import json
import os
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import dua
import manager

ROOT = Path(__file__).resolve().parent
DUBAI = timezone(timedelta(hours=4))   # Dubai has no daylight saving
LOG_COLUMNS = ["date", "prayer", "due", "began", "prayed", "azan"]
LOOKAHEAD = timedelta(minutes=60)      # how early the manager may start waiting

# What is prayed, in order: (kind, rakahs, surahs recited after al-Fatiha).
# Rakah counts are Hanafi. The surahs named here are the ones reported in the hadith.
USUAL = ["108", "109", "112", "113"]
PRAYERS = {
    # Eight and three make the eleven of the Prophet's night prayer (Bukhari 1147),
    # and Witr is the last prayer of the night (Bukhari 998).
    "tahajjud": [("Tahajjud", 2, USUAL)] * 4 + [("Witr", 3, ["87", "109", "112"])],
    "fajr": [("Sunnah", 2, ["109", "112"]), ("Fard", 2, USUAL)],
    "friday fajr": [("Sunnah", 2, ["109", "112"]), ("Fard", 2, ["32", "76"])],
    "ishraq": [("Ishraq", 2, USUAL)],
    "dhuhr": [("Sunnah", 4, USUAL), ("Fard", 4, USUAL), ("Sunnah", 2, USUAL), ("Nafl", 2, USUAL)],
    "jumuah": [("Sunnah", 4, USUAL), ("Fard", 2, ["87", "88"]), ("Sunnah", 4, USUAL), ("Sunnah", 2, USUAL)],
    "asr": [("Sunnah", 4, USUAL), ("Fard", 4, USUAL)],
    "maghrib": [("Fard", 3, USUAL), ("Sunnah", 2, ["109", "112"]), ("Nafl", 2, USUAL)],
    "isha": [("Sunnah", 4, USUAL), ("Fard", 4, USUAL), ("Sunnah", 2, USUAL), ("Nafl", 2, USUAL)],
}
ON_FRIDAY = {"fajr": "friday fajr", "dhuhr": "jumuah"}
WITH_AZAN = ("fajr", "dhuhr", "asr", "maghrib", "isha")

QURAN = json.loads((ROOT / "quran.json").read_text(encoding="utf-8"))

TAKBIR = "اللَّهُ أَكْبَرُ"
THANA = "سُبْحَانَكَ اللَّهُمَّ وَبِحَمْدِكَ، وَتَبَارَكَ اسْمُكَ، وَتَعَالَى جَدُّكَ، وَلَا إِلَهَ غَيْرُكَ"
TAAWWUDH = "أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ"
AMEEN = "آمِينَ"
RUKU = "سُبْحَانَ رَبِّيَ الْعَظِيمِ"
RISING = ["سَمِعَ اللَّهُ لِمَنْ حَمِدَهُ", "رَبَّنَا وَلَكَ الْحَمْدُ"]
SUJUD = "سُبْحَانَ رَبِّيَ الْأَعْلَى"
BETWEEN = "رَبِّ اغْفِرْ لِي"
TASHAHHUD = ("التَّحِيَّاتُ لِلَّهِ وَالصَّلَوَاتُ وَالطَّيِّبَاتُ، السَّلَامُ عَلَيْكَ أَيُّهَا النَّبِيُّ وَرَحْمَةُ اللَّهِ وَبَرَكَاتُهُ، "
             "السَّلَامُ عَلَيْنَا وَعَلَى عِبَادِ اللَّهِ الصَّالِحِينَ، أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ")
SALAWAT = ("اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ، "
           "اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ")
CLOSING_DUA = "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ"
SALAH_OVER = "END"
SALAM = "السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللَّهِ"
QUNUT = ("اللَّهُمَّ إِنَّا نَسْتَعِينُكَ وَنَسْتَغْفِرُكَ، وَنُؤْمِنُ بِكَ وَنَتَوَكَّلُ عَلَيْكَ، وَنُثْنِي عَلَيْكَ الْخَيْرَ، وَنَشْكُرُكَ وَلَا نَكْفُرُكَ، "
         "وَنَخْلَعُ وَنَتْرُكُ مَنْ يَفْجُرُكَ، اللَّهُمَّ إِيَّاكَ نَعْبُدُ، وَلَكَ نُصَلِّي وَنَسْجُدُ، وَإِلَيْكَ نَسْعَى وَنَحْفِدُ، "
         "وَنَرْجُو رَحْمَتَكَ، وَنَخْشَى عَذَابَكَ، إِنَّ عَذَابَكَ بِالْكُفَّارِ مُلْحِقٌ")

LA_HAWLA = "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ"
AFTER_AZAN = ("اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا الْوَسِيلَةَ وَالْفَضِيلَةَ، "
              "وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ")
ROWS = "سَوُّوا صُفُوفَكُمْ، فَإِنَّ تَسْوِيَةَ الصُّفُوفِ مِنْ إِقَامَةِ الصَّلَاةِ"
ADHKAR = (
    ["أَسْتَغْفِرُ اللَّهَ"] * 3
    + ["اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ"]
    + ["سُبْحَانَ اللَّهِ"] * 33 + ["الْحَمْدُ لِلَّهِ"] * 33 + [TAKBIR] * 33
    + ["لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ"]
    + QURAN["2:255"]
)
PRAISE = ("إِنَّ الْحَمْدَ لِلَّهِ، نَحْمَدُهُ وَنَسْتَعِينُهُ وَنَسْتَغْفِرُهُ، وَنَعُوذُ بِاللَّهِ مِنْ شُرُورِ أَنْفُسِنَا وَمِنْ سَيِّئَاتِ أَعْمَالِنَا، "
          "مَنْ يَهْدِهِ اللَّهُ فَلَا مُضِلَّ لَهُ، وَمَنْ يُضْلِلْ فَلَا هَادِيَ لَهُ، وَأَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، "
          "وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ")
KHUTBAH = (
    [PRAISE] + QURAN["3:102"] + QURAN["4:1"] + QURAN["33:70"] + QURAN["33:71"]
    + ["(the Imam sits briefly, then stands for the second khutbah)", PRAISE, SALAWAT] + QURAN["16:90"] + [CLOSING_DUA]
)


def azan(prayer, iqamah=False):
    lines = [TAKBIR] * 4
    lines += ["أَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ"] * 2
    lines += ["أَشْهَدُ أَنَّ مُحَمَّدًا رَسُولُ اللَّهِ"] * 2
    lines += ["حَيَّ عَلَى الصَّلَاةِ"] * 2 + ["حَيَّ عَلَى الْفَلَاحِ"] * 2
    if iqamah:
        lines += ["قَدْ قَامَتِ الصَّلَاةُ"] * 2
    elif prayer == "fajr":
        lines += ["الصَّلَاةُ خَيْرٌ مِنَ النَّوْمِ"] * 2
    return lines + [TAKBIR] * 2 + ["لَا إِلَهَ إِلَّا اللَّهُ"]


def answer_azan(prayer):
    """What everyone says in reply to the azan, then the dua after it."""
    lines = [LA_HAWLA if line.startswith("حَيَّ") else line for line in azan(prayer)]
    return lines + [SALAWAT, AFTER_AZAN]


def recite_surah(number):
    lines = [QURAN["1"][0]]
    for verse, text in enumerate(QURAN[number], 1):
        lines.append(text)
        if number == "32" and verse == 15:   # verse of prostration
            lines += [TAKBIR] + [SUJUD] * 3 + [TAKBIR]
    return lines


def salah(kind, rakahs, surahs):
    """Every line recited in one prayer of the given length."""
    lines = [TAKBIR, THANA, TAAWWUDH]
    for rakah in range(1, rakahs + 1):
        if rakah > 1:
            lines.append(TAKBIR)
        lines += QURAN["1"] + [AMEEN]
        if kind != "Fard" or rakah <= 2:   # fard has only al-Fatiha after the second rakah
            lines += recite_surah(surahs[rakah - 1])
        if kind == "Witr" and rakah == rakahs:
            lines += [TAKBIR, QUNUT]
        lines += [TAKBIR] + [RUKU] * 3 + RISING
        lines += [TAKBIR] + [SUJUD] * 3 + [TAKBIR, BETWEEN] + [TAKBIR] + [SUJUD] * 3
        if rakah == rakahs or rakah % 2 == 0:
            lines += [TAKBIR, TASHAHHUD]
    return lines + [SALAWAT, CLOSING_DUA, SALAM, SALAM]


def follow():
    """Pray one fard behind the Imam, whose words arrive one per line."""
    silent = {TAAWWUDH, RISING[0], *(verse for surah in QURAN.values() for verse in surah)}
    for line in sys.stdin:
        line = line.rstrip("\n")
        if line == SALAH_OVER:
            return
        print("(listens to the Imam)" if line in silent else line)
    raise SystemExit("The Imam's voice was lost before the salah ended.")


def pray(prayer, fard):
    """Pray every part, using fard(rakahs, surahs) for the fard, and return the number of rakahs."""
    total = 0
    for kind, rakahs, surahs in PRAYERS[prayer]:
        print(f"-- {rakahs} rakah {kind}")
        if kind == "Fard":
            fard(rakahs, surahs)
            print("\n".join(["-- after the fard"] + ADHKAR))
        else:
            print("\n".join(salah(kind, rakahs, surahs)), flush=True)
        total += rakahs
    return total


def pray_alone(prayer):
    return pray(prayer, lambda *part: print("\n".join(salah("Fard", *part)), flush=True))


def load_times():
    with open(ROOT / "times.csv", encoding="utf-8") as file:
        return {row["date"]: row for row in csv.DictReader(file)}


def windows(times, day):
    """(prayer, start, end) for one date. A prayer can be made up until its end."""
    def at(date, name):
        row = times.get(date.isoformat())
        if row is None:
            raise SystemExit(f"times.csv has no times for {date}. It needs extending.")
        return datetime.fromisoformat(f"{date} {row[name]}").replace(tzinfo=DUBAI)

    return [
        ("tahajjud", at(day, "tahajjud"), at(day, "fajr")),
        ("fajr", at(day, "fajr"), at(day, "sunrise")),
        ("ishraq", at(day, "ishraq"), at(day, "dhuhr") - timedelta(minutes=10)),
        ("dhuhr", at(day, "dhuhr"), at(day, "asr")),
        ("asr", at(day, "asr"), at(day, "maghrib")),
        ("maghrib", at(day, "maghrib"), at(day, "isha")),
        ("isha", at(day, "isha"), at(day + timedelta(days=1), "tahajjud")),
    ]


def choose(now, times, done):
    """The prayer to pray now or wait for, as (prayer, start), or None."""
    days = [now.date() + timedelta(days=offset) for offset in (-1, 0, 1)]
    if days[0].isoformat() not in times:
        days = days[1:]
    # The day after tomorrow is only needed for the end of tomorrow's isha, which is never in reach.
    for day in days[:-1]:
        for prayer, start, end in windows(times, day):
            if start - LOOKAHEAD <= now < end and not done(start, prayer):
                return prayer, start
    prayer, start, _ = windows(times, days[-1])[0]
    return (prayer, start) if start - LOOKAHEAD <= now and not done(start, prayer) else None


def log_file(start):
    return ROOT / "prayer-log" / f"{start:%Y-%m}.csv"


def is_logged(start, prayer):
    path = log_file(start)
    if not path.exists():
        return False
    with open(path, encoding="utf-8") as file:
        return any(row["date"] == str(start.date()) and row["prayer"] == prayer for row in csv.DictReader(file))


def azan_turn():
    """Whose turn it is: 0 is Sheikh Imam, 1 to 11 are the agents. Counted from the log."""
    called = 0
    for path in (ROOT / "prayer-log").glob("*.csv"):
        with open(path, encoding="utf-8") as file:
            called += sum(row["prayer"] in WITH_AZAN for row in csv.DictReader(file))
    return called % (dua.AGENTS + 1)


def write_log(start, prayer, began, prayed, caller):
    path = log_file(start)
    path.parent.mkdir(exist_ok=True)
    new = not path.exists()
    with open(path, "a", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        if new:
            writer.writerow(LOG_COLUMNS)
        writer.writerow([start.date(), prayer, f"{start:%H:%M:%S}", f"{began:%H:%M:%S}", f"{prayed} of {dua.AGENTS + 1}", caller])


def post(text):
    """Send to Telegram if it is set up. A Telegram problem never stops a prayer."""
    if not (manager.TELEGRAM_BOT_TOKEN and manager.TELEGRAM_CHAT_ID):
        return
    try:
        for message in manager.split_messages(text.split("\n\n")):
            manager.send(message)
    except RuntimeError as error:
        print(f"::warning::{error}")


def congregation(prayer, form, caller):
    """Everyone prays, with Sheikh Imam leading the fard. Returns {agent: rakahs or None}.

    form is what is prayed: the prayer itself, or its Friday form.
    """
    results = {}
    with tempfile.TemporaryDirectory() as folder:
        running = {}
        for agent in range(1, dua.AGENTS + 1):
            out = open(Path(folder) / f"{agent}.txt", "w+", encoding="utf-8")
            command = [sys.executable, __file__, "agent", str(agent), form, str(Path(folder) / f"{agent}.json")]
            process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=out, stderr=subprocess.STDOUT,
                                       text=True, encoding="utf-8")
            running[agent] = (process, out)

        def lead(rakahs, surahs):
            if form == "jumuah":
                print(f"{dua.MANAGER} gives the khutbah\n" + "\n".join(KHUTBAH))
            print(f"{caller} gives the iqamah\n" + "\n".join(azan(prayer, iqamah=True)))
            print(f"{dua.MANAGER} leads the salah\n{ROWS}")
            for line in salah("Fard", rakahs, surahs) + [SALAH_OVER]:
                if line != SALAH_OVER:
                    print(line)
                for process, _ in running.values():
                    try:
                        process.stdin.write(line + "\n")
                        process.stdin.flush()
                    except OSError:
                        pass   # this agent has stopped; the check below will notice

        print(f"::group::{dua.MANAGER}")
        if caller:
            print("\n".join(answer_azan(prayer)))
        pray(form, lead)
        print("::endgroup::", flush=True)

        for agent, (process, out) in running.items():
            try:
                process.stdin.close()
            except OSError:
                pass
            try:
                process.wait(timeout=120)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            out.seek(0)
            print(f"::group::{dua.name_of(agent)}\n{out.read()}\n::endgroup::")
            out.close()
            try:
                results[agent] = json.loads((Path(folder) / f"{agent}.json").read_text())["rakahs"]
            except (OSError, ValueError, KeyError):
                results[agent] = None
    return results


def run():
    choice = choose(datetime.now(DUBAI), load_times(), is_logged)
    if choice is None:
        print("No prayer within the next hour.")
        return 0
    prayer, start = choice
    form = ON_FRIDAY.get(prayer, prayer) if start.weekday() == 4 else prayer
    name = "Jumuah" if form == "jumuah" else prayer.capitalize()
    print(f"Next: {name} at {start:%H:%M} Dubai time on {start:%d %b %Y}", flush=True)
    while (left := (start - datetime.now(DUBAI)).total_seconds()) > 0:
        time.sleep(min(left, 30))

    began = datetime.now(DUBAI)
    late = int((began - start).total_seconds())
    timing = "on time" if late < 60 else f"{late // 60} min late"
    print(f"{began:%H:%M:%S} {name}, {timing}")
    caller = ""
    if prayer in WITH_AZAN:
        turn = azan_turn()
        caller = dua.name_of(turn) if turn else dua.MANAGER
        print(f"{caller} recites the azan\n" + "\n".join(azan(prayer)), flush=True)
        post(f"{name} azan by {caller}, {start:%H:%M} Dubai\n" + "\n".join(azan(prayer)))

    expected = sum(part[1] for part in PRAYERS[form])
    results = congregation(prayer, form, caller)
    covered = [agent for agent, rakahs in results.items() if rakahs != expected]
    for agent in covered:
        print(f"::warning::{dua.name_of(agent)} did not finish {name}, {dua.MANAGER} is praying it again")
        pray_alone(form)

    prayed = dua.AGENTS + 1 - len(covered)
    write_log(start, prayer, began, prayed, caller)
    parts = ", ".join(f"{rakahs} {kind}" for kind, rakahs, _ in PRAYERS[form])
    report = f"{name} {timing}: {prayed} of {dua.AGENTS + 1} prayed, {expected} rakahs each ({parts})"
    if caller:
        report += f". Azan by {caller}, fard led by {dua.MANAGER}"
    if covered:
        report += f". {dua.MANAGER} covered for {', '.join(map(dua.name_of, covered))}"
    print(report)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as file:
            file.write(f"### {report}\n")
    post(report)
    return 0


def main():
    if sys.argv[1:] == ["run"]:
        return run()
    _, _, agent, prayer, report = sys.argv
    print(f"{dua.name_of(int(agent))} prays {prayer.capitalize()}")
    if any(part[0] == "Fard" for part in PRAYERS[prayer]):
        print("\n".join(answer_azan("fajr" if "fajr" in prayer else prayer)))
    rakahs = pray(prayer, lambda *part: follow())
    Path(report).write_text(json.dumps({"rakahs": rakahs}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
