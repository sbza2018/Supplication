"""Dubai prayer times worked out from the sun's position, for any date, so they never run out.

A port of the Dubai method of the adhan library (MIT licence, github.com/batoulapps/adhan-js), which
the page uses too, so both always agree. Times published officially can be put in published.csv
and are used instead of the calculated ones.
"""
import csv
from bisect import bisect_right
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from math import acos, asin, atan, atan2, cos, degrees, floor, radians, sin, tan
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LATITUDE, LONGITUDE = 25.2048, 55.2708
TWILIGHT = 18.2                                  # degrees below the horizon for fajr and isha
MINUTES_ADDED = {"sunrise": -3, "dhuhr": 3, "asr": 3, "maghrib": 3}
ISHRAQ_AFTER_SUNRISE = 20
PRAYERS = ("tahajjud", "fajr", "sunrise", "ishraq", "dhuhr", "asr", "maghrib", "isha")
UTC, DUBAI = timezone.utc, timezone(timedelta(hours=4))


def sun(julian_day):
    """Declination, right ascension and sidereal time in degrees (Meeus, Astronomical Algorithms)."""
    t = (julian_day - 2451545) / 36525
    mean = (280.4664567 + 36000.76983 * t + 0.0003032 * t ** 2) % 360
    moon = (218.3165 + 481267.8813 * t) % 360
    node = (125.04452 - 1934.136261 * t + 0.0020708 * t ** 2 + t ** 3 / 450000) % 360
    anomaly = radians((357.52911 + 35999.05029 * t - 0.0001537 * t ** 2) % 360)
    centre = ((1.914602 - 0.004817 * t - 0.000014 * t ** 2) * sin(anomaly)
              + (0.019993 - 0.000101 * t) * sin(2 * anomaly) + 0.000289 * sin(3 * anomaly))
    omega = radians(125.04 - 1934.136 * t)
    apparent = radians((mean + centre - 0.00569 - 0.00478 * sin(omega)) % 360)
    tilt = 23.439291 - 0.013004167 * t - 0.0000001639 * t ** 2 + 0.0000005036 * t ** 3
    seen_tilt = radians(tilt + 0.00256 * cos(omega))
    sidereal = (280.46061837 + 360.98564736629 * (t * 36525) + 0.000387933 * t ** 2 - t ** 3 / 38710000) % 360
    n, l, m = radians(node), radians(mean), radians(moon)
    longitude_shift = (-17.2 * sin(n) - 1.32 * sin(2 * l) - 0.23 * sin(2 * m) + 0.21 * sin(2 * n)) / 3600
    tilt_shift = (9.2 * cos(n) + 0.57 * cos(2 * l) + 0.1 * cos(2 * m) - 0.09 * cos(2 * n)) / 3600
    return (degrees(asin(sin(seen_tilt) * sin(apparent))),
            degrees(atan2(cos(seen_tilt) * sin(apparent), cos(apparent))) % 360,
            sidereal + longitude_shift * cos(radians(tilt + tilt_shift)))


def between(middle, before, after, n, angle=False):
    a, b = middle - before, after - middle
    if angle:
        a, b = a % 360, b % 360
    return middle + n / 2 * (a + b + n * (b - a))


@lru_cache(maxsize=512)
def solar_times(day):
    """The five prayers and sunrise as UTC datetimes, rounded to the minute."""
    julian_day = day.toordinal() + 1721424.5
    (d1, a1, _), (d2, a2, sidereal), (d3, a3, _) = (sun(julian_day + shift) for shift in (-1, 0, 1))
    west, phi = -LONGITUDE, radians(LATITUDE)
    transit = ((a2 + west - sidereal) / 360) % 1
    expected = ((12 - LONGITUDE / 15) / 24) % 1
    transit += -1 if transit - expected > .5 else 1 if expected - transit > .5 else 0

    def noon():
        hour = (sidereal + 360.985647 * transit) % 360 - west - between(a2, a1, a3, transit, True) % 360
        if not -180 <= hour <= 180:
            hour -= 360 * floor(hour / 360 + .5)
        return (transit - hour / 360) * 24

    def at_height(height, afternoon):
        start = degrees(acos((sin(radians(height)) - sin(phi) * sin(radians(d2))) / (cos(phi) * cos(radians(d2)))))
        m = transit + (start if afternoon else -start) / 360
        hour = radians((sidereal + 360.985647 * m) % 360 - west - between(a2, a1, a3, m, True) % 360)
        tilt = radians(between(d2, d1, d3, m))
        seen = degrees(asin(sin(phi) * sin(tilt) + cos(phi) * cos(tilt) * cos(hour)))
        return (m + (seen - height) / (360 * cos(tilt) * cos(phi) * sin(hour))) * 24

    shadow = degrees(atan(1 / (1 + tan(radians(abs(LATITUDE - d2))))))
    hours = {"fajr": at_height(-TWILIGHT, False), "sunrise": at_height(-50 / 60, False), "dhuhr": noon(),
             "asr": at_height(shadow, True), "maghrib": at_height(-50 / 60, True), "isha": at_height(-TWILIGHT, True)}
    midnight = datetime(day.year, day.month, day.day, tzinfo=UTC)
    times = {}
    for name, value in hours.items():
        whole = floor(value)
        minutes = floor((value - whole) * 60)
        seconds = floor((value - (whole + minutes / 60)) * 3600)
        times[name] = to_minute(midnight + timedelta(hours=whole, minutes=minutes + MINUTES_ADDED.get(name, 0), seconds=seconds))
    return times


def to_minute(moment):
    seconds = moment.second
    return moment.replace(microsecond=0) + timedelta(seconds=60 - seconds if seconds >= 30 else -seconds)


class Timetable:
    """Behaves like {"2026-12-24": {"fajr": "05:38", ..., "ramadan": "0"}} for every date."""

    def __init__(self):
        with open(ROOT / "published.csv", encoding="utf-8") as file:
            self.published = {row["date"]: row for row in csv.DictReader(file)}
        with open(ROOT / "ramadan.csv", encoding="utf-8") as file:
            self.ramadan = [(date.fromisoformat(row["start"]), int(row["days"])) for row in csv.DictReader(file)]
        self.starts = [start for start, _ in self.ramadan]
        self.rows = {}

    def __getitem__(self, name):
        if name not in self.rows:
            self.rows[name] = self.work_out(date.fromisoformat(name))
        return self.rows[name]

    def get(self, name, default=None):
        return self[name]

    def __contains__(self, name):
        return True

    def work_out(self, day):
        today, before = solar_times(day), solar_times(day - timedelta(days=1))
        night = today["fajr"] - before["maghrib"]
        moments = {**today, "tahajjud": to_minute(before["maghrib"] + night * 2 / 3)}
        row = {name: f"{moment.astimezone(DUBAI):%H:%M}" for name, moment in moments.items()}
        row.update({name: value for name, value in self.published.get(str(day), {}).items() if value and name != "date"})
        sunrise = datetime.strptime(row["sunrise"], "%H:%M") + timedelta(minutes=ISHRAQ_AFTER_SUNRISE)
        row["ishraq"] = f"{sunrise:%H:%M}"
        if day > self.starts[-1] + timedelta(days=40):
            raise SystemExit("ramadan.csv has ended and needs extending.")
        at = bisect_right(self.starts, day) - 1
        number = (day - self.starts[at]).days + 1 if at >= 0 else 0
        row["ramadan"] = str(number if at >= 0 and number <= self.ramadan[at][1] else 0)
        return {name: row[name] for name in (*PRAYERS, "ramadan")}
