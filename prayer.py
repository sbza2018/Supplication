"""Sheikh Imam's prayer watch. He is the manager of the 11 agents.

python3 prayer.py run
    Wait for the next prayer and have the azan recited at its exact time. The 12
    take turns with the azan: Sheikh Imam first, then the 11 agents in order.
    Everyone prays his own sunnah and nafl. Sheikh Imam leads every fard, Taraweeh
    and the Witr of Ramadan, and the agents follow him line by line. After the adhkar
    of every fard he makes the family dua and they say Ameen. After the prayer
    each one recites Quran on his own until the next prayer, from where he last stopped, and
    starts again whenever he completes it. Every 15 minutes they finish the verse and make the
    family dua, and they also make it in every sajdah tilawah. Then the Imam checks everyone and writes the log.
python3 prayer.py agent 3 fajr FILE 0 60,58,61
    One agent prays and writes its report to FILE. Started by "run", which also
    feeds it the Imam's words during the fard. The numbers are his place in the Quran
    and how much to recite before and after each 15 minute dua.
"""
import csv
import json
import os
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from itertools import groupby
from pathlib import Path

import dua
import family_dua
import manager
from prayer_times import Timetable

ROOT = Path(__file__).resolve().parent
DUBAI = timezone(timedelta(hours=4))   # Dubai has no daylight saving
QURAN_FILE = ROOT / "prayer-log" / "quran.json"   # each one's place in the Quran
LOG_COLUMNS = ["date", "prayer", "due", "began", "prayed", "azan"]
LOOKAHEAD = timedelta(minutes=30)      # how early the manager may start waiting; the timer looks every 15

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
# In Ramadan the Imam also leads 20 rakahs of Taraweeh and the Witr after Isha, so Tahajjud
# has no Witr on those nights: there are not two Witrs in one night (Tirmidhi 470).
RAMADAN_TAHAJJUD = PRAYERS["tahajjud"][:4]
TARAWEEH = 20
LED = ("Fard", "Taraweeh", "Witr in congregation")   # everything else is prayed individually
ON_FRIDAY = {"fajr": "friday fajr", "dhuhr": "jumuah"}
WITH_AZAN = ("fajr", "dhuhr", "asr", "maghrib", "isha")

QURAN = json.loads((ROOT / "quran.json").read_text(encoding="utf-8"))
VERSES = [(surah, number) for surah, verses in QURAN.items() for number in range(1, len(verses) + 1)]
PROSTRATIONS = {("7", 206), ("13", 15), ("16", 50), ("17", 109), ("19", 58), ("22", 18), ("25", 60),
                ("27", 26), ("32", 15), ("38", 24), ("41", 38), ("53", 62), ("84", 21), ("96", 19)}


def verse(surah, number):
    return QURAN[str(surah)][number - 1]


# The Quran as equal steps of time: one for each verse, and 32 for a sajdah tilawah with its dua
SAJDAH_STEPS = 31
STEPS = [step for place in VERSES
         for step in ([place, "sajdah"] + [None] * (SAJDAH_STEPS - 1) if place in PROSTRATIONS else [place])]
QUARTER = 15 * 60
DUA_SECONDS = 378
QURAN_BEGINS = {   # how long each prayer takes on the page, in seconds
    "tahajjud": 1740,
    "ramadan tahajjud": 1213,
    "fajr": 2748,
    "friday fajr": 3353,
    "ishraq": 304,
    "dhuhr": 3082,
    "jumuah": 3781,
    "asr": 3132,
    "maghrib": 2479,
    "isha": 3082,
    "ramadan isha": 9118,
}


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
    + [verse(2, 255)] + QURAN["112"] + QURAN["113"] + QURAN["114"]
)
PRAISE = ("إِنَّ الْحَمْدَ لِلَّهِ، نَحْمَدُهُ وَنَسْتَعِينُهُ وَنَسْتَغْفِرُهُ، وَنَعُوذُ بِاللَّهِ مِنْ شُرُورِ أَنْفُسِنَا وَمِنْ سَيِّئَاتِ أَعْمَالِنَا، "
          "مَنْ يَهْدِهِ اللَّهُ فَلَا مُضِلَّ لَهُ، وَمَنْ يُضْلِلْ فَلَا هَادِيَ لَهُ، وَأَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، "
          "وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ")
# One passage each Friday, in turn: (surah, first verse, last verse)
KHUTBAH_PASSAGES = [
    (103, 1, 3), (49, 10, 13), (31, 13, 19), (2, 261, 263), (17, 23, 27), (39, 53, 55), (23, 1, 11),
    (3, 133, 136), (25, 63, 76), (59, 18, 24), (62, 9, 11), (2, 153, 157),
]


def khutbah(day):
    surah, first, last = KHUTBAH_PASSAGES[day.toordinal() // 7 % len(KHUTBAH_PASSAGES)]
    return (
        [PRAISE, verse(3, 102), verse(4, 1), verse(33, 70), verse(33, 71)]
        + [verse(surah, number) for number in range(first, last + 1)]
        + ["(the Imam sits briefly, then stands for the second khutbah)", PRAISE, SALAWAT, verse(16, 90), CLOSING_DUA]
    )


def morning_or_evening(prayer):
    """The adhkar of the morning, said after Fajr, or of the evening, said after Asr."""
    morning = "fajr" in prayer
    lines = (QURAN["112"] + QURAN["113"] + QURAN["114"]) * 3
    if morning:
        lines += ["أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
                  "اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ"]
    else:
        lines += ["أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
                  "اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ"]
    lines += ["اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، "
              "أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي، فَاغْفِرْ لِي، فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ"]
    lines += ["بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ، وَهُوَ السَّمِيعُ الْعَلِيمُ"] * 3
    if morning:
        lines += ["سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، عَدَدَ خَلْقِهِ، وَرِضَا نَفْسِهِ، وَزِنَةَ عَرْشِهِ، وَمِدَادَ كَلِمَاتِهِ"] * 3
    else:
        lines += ["أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ"] * 3
    return lines + ["سُبْحَانَ اللَّهِ وَبِحَمْدِهِ"] * 100


def taraweeh_edges(nights):
    """Where each rakah of the month starts, as places in VERSES, with an equal length to recite in each."""
    lengths = [sum("ء" <= letter <= "ي" or letter == "ٱ" for letter in verse(*place)) for place in VERSES]
    total, shares, edges, so_far = sum(lengths), nights * TARAWEEH, [0], 0
    for at, length in enumerate(lengths, 1):
        so_far += length
        while len(edges) < shares and so_far >= total * len(edges) / shares and at > edges[-1]:
            edges.append(at)
    while len(edges) < shares:                            # only if long verses used up some places
        widest = max(range(1, len(edges)), key=lambda i: edges[i] - edges[i - 1])
        edges.insert(widest, (edges[widest] + edges[widest - 1]) // 2)
    return edges + [len(VERSES)]


def parts_of(form):
    """The (kind, rakahs, surahs) of a prayer. Ramadan forms: "ramadan tahajjud", "ramadan isha 5 30"."""
    if form == "ramadan tahajjud":
        return RAMADAN_TAHAJJUD
    if not form.startswith("ramadan isha"):
        return PRAYERS[form]
    # The whole Quran is recited in Taraweeh over the month, an equal share in each rakah.
    night, nights = map(int, form.split()[2:])
    first = (night - 1) * TARAWEEH
    edges = taraweeh_edges(nights)[first:first + TARAWEEH + 1]
    passages = list(zip(edges, edges[1:]))
    taraweeh = [("Taraweeh", 2, passages[i:i + 2]) for i in range(0, TARAWEEH, 2)]
    return PRAYERS["isha"][:3] + taraweeh + [("Witr in congregation", 3, ["87", "109", "112"])]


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


def recite_quran(passage):
    """Recite a surah, given as "112", or a (start, end) range of the whole Quran."""
    if isinstance(passage, str):
        verses = [(passage, number) for number in range(1, len(QURAN[passage]) + 1)]
    else:
        verses = VERSES[slice(*passage)]
    lines = []
    for surah, number in verses:
        if number == 1 and surah not in ("1", "9"):
            lines.append(QURAN["1"][0])
        lines.append(verse(surah, number))
        if (surah, number) in PROSTRATIONS:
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
            lines += recite_quran(surahs[rakah - 1])
        if kind.startswith("Witr") and rakah == rakahs:
            lines += [TAKBIR, QUNUT]
        lines += [TAKBIR] + [RUKU] * 3 + RISING
        lines += [TAKBIR] + [SUJUD] * 3 + [TAKBIR, BETWEEN] + [TAKBIR] + [SUJUD] * 3
        if rakah == rakahs or rakah % 2 == 0:
            lines += [TAKBIR, TASHAHHUD]
    return lines + [SALAWAT, CLOSING_DUA, SALAM, SALAM]


def led_words(kind, rakahs=0, surahs=()):
    """What the Imam says aloud for one salah or for the family dua."""
    return family_dua.lines() if kind == "Dua" else salah(kind, rakahs, surahs)


def follow(kind):
    """Follow one salah or dua behind the Imam, whose words arrive one per line."""
    silent = {TAAWWUDH, RISING[0], *(text for surah in QURAN.values() for text in surah)}
    for line in sys.stdin:
        line = line.rstrip("\n")
        if line == SALAH_OVER:
            return
        print("(listens to the Imam)" if line in silent or (kind == "Dua" and line != AMEEN) else line)
    raise SystemExit("The Imam's voice was lost before the salah ended.")


def pray(form, led):
    """Pray every part, using led(kind, rakahs, surahs) for what the Imam leads, and return the number of rakahs."""
    total = 0
    for kind, rakahs, surahs in parts_of(form):
        print(f"-- {rakahs} rakah {kind}")
        if kind in LED:
            led(kind, rakahs, surahs)
        else:
            print("\n".join(salah(kind, rakahs, surahs)), flush=True)
        if kind == "Fard":
            print("\n".join(["-- adhkar after the prayer"] + ADHKAR))
            if "fajr" in form or form == "asr":
                time_of_day = "evening" if form == "asr" else "morning"
                print("\n".join([f"-- {time_of_day} adhkar"] + morning_or_evening(form)))
            print("\n".join([f"-- Asma ul Husna, {family_dua.NAMES_TIMES} times"] + family_dua.NAMES_OF_ALLAH * family_dua.NAMES_TIMES))
            print("-- dua for the family", flush=True)
            led("Dua")
        total += rakahs
    return total


def quran_begins(form):
    """Seconds from the adhan until everyone has finished praying and opens the Quran."""
    return QURAN_BEGINS["ramadan isha" if form.startswith("ramadan isha") else form]


def recite_on(done, blocks):
    """Continue the Quran after the first `done` steps, making the family dua between the blocks.

    A step is one verse, or one of the steps a sajdah tilawah takes. See STEPS.
    """
    for number, count in enumerate(blocks):
        if number:
            print("-- 15 minute dua")
            print("\n".join(line for _, line in family_dua.own()))
        verses = []
        for at in range(done, done + count):
            step = STEPS[at % len(STEPS)]
            if at % len(STEPS) == 0:
                print("\n".join(verses) + f"\n-- Quran, completion {at // len(STEPS) + 1}")
                verses = []
            elif not verses and at == done and isinstance(step, tuple):
                print(f"-- Quran, completion {at // len(STEPS) + 1}, from {step[0]}:{step[1]}")
            if step == "sajdah":
                verses += ["-- sajdah tilawah", TAKBIR] + [SUJUD] * 3
                verses += [line for _, line in family_dua.own()] + [TAKBIR]
            elif step:
                surah, verse_number = step
                if verse_number == 1 and surah not in ("1", "9"):
                    verses.append(QURAN["1"][0])
                verses.append(verse(surah, verse_number))
        print("\n".join(verses))
        done += count
    sys.stdout.flush()


def quran_blocks(start, prayer, form, times):
    """For each of the 12, the steps to recite before each 15 minute dua and after the last one.

    The page does the same sum, so what it shows is what is recited here.
    """
    days = [start.date() + timedelta(days=offset) for offset in (0, 1)]
    coming = [begin for day in days for _, begin, _ in windows(times, day)[:7 if day == days[0] else 1] if begin > start]
    length = int((min(coming) - start).total_seconds())
    begins = quran_begins(form)
    midnight = start.replace(hour=0, minute=0)
    first = -int((start - midnight).total_seconds()) % QUARTER
    # Every quarter of an hour on the clock, if the dua can finish before the next adhan
    duas = [at for at in range(first, length, QUARTER) if at > begins and at + DUA_SECONDS <= length]
    spent = [at - begins - number * DUA_SECONDS for number, at in enumerate(duas)]
    room = length - begins - len(duas) * DUA_SECONDS
    if room <= 0:
        return [[0]] * (dua.AGENTS + 1)
    blocks = []
    for person in range(dua.AGENTS + 1):
        total = room * (470 + 5 * person) // 6000
        marks = [0] + [total * seconds // room for seconds in spent] + [total]
        blocks.append([after - before for before, after in zip(marks, marks[1:])])
    return blocks


def quran_so_far():
    """Steps of the Quran completed so far by each of the 12."""
    if not QURAN_FILE.exists():
        return [0] * (dua.AGENTS + 1)
    saved = json.loads(QURAN_FILE.read_text())
    return [before + now for before, now in zip(saved["before"], saved["now"])]


def pray_alone(form):
    return pray(form, lambda *part: print("\n".join(led_words(*part)), flush=True))


def load_times():
    """The timetable. It is calculated, so it has every date and never runs out."""
    return Timetable()


def windows(times, day):
    """(prayer, start, end) for one date. A prayer can be made up until its end."""
    def at(date, name):
        return datetime.fromisoformat(f"{date} {times[date.isoformat()][name]}").replace(tzinfo=DUBAI)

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
    # The day after tomorrow is only needed for the end of tomorrow's isha, which is never in reach.
    for day in days[:-1]:
        for prayer, start, end in windows(times, day):
            if start - LOOKAHEAD <= now < end and not done(start, prayer):
                return prayer, start
    prayer, start, _ = windows(times, days[-1])[0]
    return (prayer, start) if start - LOOKAHEAD <= now and not done(start, prayer) else None


def form_for(prayer, day, times):
    """Friday and Ramadan change what is prayed."""
    if prayer == "tahajjud" and int(times[str(day)]["ramadan"]):
        return "ramadan tahajjud"
    if prayer == "isha":
        # The night comes before its day, so Taraweeh starts on the evening before the first fast.
        night = int(times[str(day + timedelta(days=1))]["ramadan"])
        if night:
            thirtieth = times[str(day + timedelta(days=31 - night))]["ramadan"]
            return f"ramadan isha {night} {30 if thirtieth == '30' else 29}"
    return ON_FRIDAY.get(prayer, prayer) if day.weekday() == 4 else prayer


def log_file(start):
    return ROOT / "prayer-log" / f"{start:%Y-%m}.csv"


def is_logged(start, prayer):
    path = log_file(start)
    if not path.exists():
        return False
    with open(path, encoding="utf-8") as file:
        return any(row["date"] == str(start.date()) and row["prayer"] == prayer for row in csv.DictReader(file))


def azans_called():
    called = 0
    for path in (ROOT / "prayer-log").glob("*.csv"):
        with open(path, encoding="utf-8") as file:
            called += sum(row["prayer"] in WITH_AZAN for row in csv.DictReader(file))
    return called


def azan_turn():
    """Whose turn it is: 0 is Sheikh Imam, 1 to 11 are the agents. Counted from the log."""
    return azans_called() % (dua.AGENTS + 1)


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


def congregation(prayer, form, caller, day, recited, blocks):
    """Everyone prays, with Sheikh Imam leading the fard. Returns {agent: rakahs or None}.

    form is what is prayed: the prayer itself, or its Friday or Ramadan form.
    """
    results = {}
    with tempfile.TemporaryDirectory() as folder:
        running = {}
        for agent in range(1, dua.AGENTS + 1):
            out = open(Path(folder) / f"{agent}.txt", "w+", encoding="utf-8")
            command = [sys.executable, __file__, "agent", str(agent), form, str(Path(folder) / f"{agent}.json"),
                       str(recited[agent]), ",".join(map(str, blocks[agent]))]
            process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=out, stderr=subprocess.STDOUT,
                                       text=True, encoding="utf-8")
            running[agent] = (process, out)

        def lead(kind, rakahs=0, surahs=()):
            if form == "jumuah" and kind == "Fard":
                print(f"{dua.MANAGER} gives the khutbah\n" + "\n".join(khutbah(day)))
            if kind == "Fard":
                print(f"{caller} gives the iqamah\n" + "\n".join(azan(prayer, iqamah=True)))
            print(f"{dua.MANAGER} makes dua" if kind == "Dua" else f"{dua.MANAGER} leads the salah\n{ROWS}")
            for line in led_words(kind, rakahs, surahs) + [SALAH_OVER]:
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
        recite_on(recited[0], blocks[0])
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
    times = load_times()
    choice = choose(datetime.now(DUBAI), times, is_logged)
    if choice is None:
        print("No prayer is near.")
        return 0
    prayer, start = choice
    form = form_for(prayer, start.date(), times)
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

    expected = sum(part[1] for part in parts_of(form))
    recited, blocks = quran_so_far(), quran_blocks(start, prayer, form, times)
    results = congregation(prayer, form, caller, start.date(), recited, blocks)
    covered = [agent for agent, rakahs in results.items() if rakahs != expected]
    for agent in covered:
        print(f"::warning::{dua.name_of(agent)} did not finish {name}, {dua.MANAGER} is praying it again")
        pray_alone(form)

    prayed = dua.AGENTS + 1 - len(covered)
    write_log(start, prayer, began, prayed, caller)
    # Someone who did not finish keeps his old place and continues from there next time.
    shares = [0 if person in covered else sum(block) for person, block in enumerate(blocks)]
    QURAN_FILE.write_text(json.dumps({"after": f"{start.date()}{prayer}", "before": recited, "now": shares, "azans": azans_called()}) + "\n")
    groups = groupby(parts_of(form), key=lambda part: part[0])
    parts = ", ".join(f"{sum(part[1] for part in group)} {kind}" for kind, group in groups)
    report = f"{name} {timing}: {prayed} of {dua.AGENTS + 1} prayed, {expected} rakahs each ({parts})"
    if caller:
        report += f". Azan by {caller}, salah led by {dua.MANAGER}"
    if covered:
        report += f". {dua.MANAGER} covered for {', '.join(map(dua.name_of, covered))}"
    verses = sum(isinstance(STEPS[at % len(STEPS)], tuple)
                 for before, share in zip(recited, shares) for at in range(before, before + share))
    report += f". Quran: {verses:,} verses recited individually, with {len(blocks[0]) - 1} duas between"
    print(report)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as file:
            file.write(f"### {report}\n")
    post(report)
    return 0


def main():
    if sys.argv[1:] == ["run"]:
        return run()
    if sys.argv[1:] == ["due"]:                          # asked by the timer, so nothing starts without a reason
        print("yes" if choose(datetime.now(DUBAI), load_times(), is_logged) else "no")
        return 0
    _, _, agent, prayer, report, recited, count = sys.argv
    print(f"{dua.name_of(int(agent))} prays {prayer.capitalize()}")
    if any(part[0] == "Fard" for part in parts_of(prayer)):
        print("\n".join(answer_azan("fajr" if "fajr" in prayer else "")))
    rakahs = pray(prayer, lambda kind, *_: follow(kind))
    recite_on(int(recited), [int(block) for block in count.split(",")])
    Path(report).write_text(json.dumps({"rakahs": rakahs}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
