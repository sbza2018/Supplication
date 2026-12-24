"""Writes the data the 3D page needs into web/. Run it after changing prayer.py, published.csv or ramadan.csv."""
import json
import shutil

import dua
import family_dua
import prayer as p

FORMS = ["tahajjud", "ramadan tahajjud", "fajr", "friday fajr", "ishraq", "dhuhr", "jumuah", "asr", "maghrib", "isha"]
forms = {form: [part for part in p.parts_of(form)] for form in FORMS}
forms["ramadan isha"] = [(kind, rakahs, None if kind == "Taraweeh" else surahs)
                         for kind, rakahs, surahs in p.parts_of("ramadan isha 1 30")]
used = {surah for parts in forms.values() for _, _, surahs in parts for surah in surahs or ()}
data = {
    "imam": dua.MANAGER, "names": dua.NAMES, "forms": forms, "led": p.LED,
    "azan": p.azan("asr"), "fajrAzan": p.azan("fajr"), "iqamah": p.azan("asr", iqamah=True),
    "quran": {surah: p.recite_quran(surah) for surah in sorted(used, key=int)}, "fatiha": p.QURAN["1"] + [p.AMEEN],
    "takbir": p.TAKBIR, "thana": p.THANA, "ruku": p.RUKU, "rising": p.RISING, "sujud": p.SUJUD, "between": p.BETWEEN,
    "tashahhud": p.TASHAHHUD, "salawat": p.SALAWAT, "closing": p.CLOSING_DUA, "salam": p.SALAM, "qunut": p.QUNUT,
    "praise": p.PRAISE, "khutbah": [p.verse(3, 102), p.verse(4, 1), p.verse(33, 70), p.verse(33, 71)],
    "khutbahs": [[p.verse(surah, n) for n in range(first, last + 1)] for surah, first, last in p.KHUTBAH_PASSAGES], "khutbah2": [p.verse(16, 90), p.CLOSING_DUA],
    "asma": family_dua.NAMES_OF_ALLAH, "asmaTimes": family_dua.NAMES_TIMES, "familyDua": family_dua.DUAS, "ameen": p.AMEEN,
    "begins": p.QURAN_BEGINS, "duaSeconds": p.DUA_SECONDS, "sajdahSteps": p.SAJDAH_STEPS,
    "sajdahs": sorted([int(surah), number] for surah, number in p.PROSTRATIONS),
    "seconds": {p.verse(*place.split(":")[:1], int(place.split(":")[1])): secs for place, secs in
                json.loads((p.ROOT / "web-src" / "imam_seconds.json").read_text()).items()},
    "wall": {"band": p.verse(2, 43), "ring": " ".join(p.verse(24, 35).lstrip("۞").split()[:4]).rstrip("ۚ")},
    "adhkar": p.ADHKAR, "morning": p.morning_or_evening("fajr"), "evening": p.morning_or_evening("asr"),
    "taraweeh": {nights: p.taraweeh_edges(nights) for nights in (29, 30)}, "answer": p.AFTER_AZAN,
}
(p.ROOT / "web" / "data.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
names = json.loads((p.ROOT / "web-src" / "surahs.json").read_text(encoding="utf-8"))
(p.ROOT / "web" / "quran.json").write_text(
    json.dumps({"names": names, "verses": list(p.QURAN.values())}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
for name in ("published.csv", "ramadan.csv"):
    shutil.copy(p.ROOT / name, p.ROOT / "web" / name)
