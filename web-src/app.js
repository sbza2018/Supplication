// The 3D view of Sheikh Imam and the 11 Abdallahs. Built into web/app.js with esbuild.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CalculationMethod, Coordinates, PrayerTimes, SunnahTimes } from "adhan";
import { makePeople } from "./people.js";
import { makeMosque, MINBAR } from "./mosque.js";

const LOG = "https://raw.githubusercontent.com/sbza2018/Supplication/main/prayer-log/";
const ORDER = ["tahajjud", "fajr", "ishraq", "dhuhr", "asr", "maghrib", "isha"];
const WITH_AZAN = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
const DAY = 86400e3, query = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const title = s => s[0].toUpperCase() + s.slice(1);
const key = ms => new Date(ms).toISOString().slice(0, 10);          // ms are Dubai wall-clock time
const realNow = () => Date.now() + 4 * 3600e3;
const shift = query.get("at") ? Date.parse(query.get("at") + "Z") - realNow() : 0;
const now = () => realNow() + shift;

let data, log = {}, calls = 0, preview = null, quran = null, progress = null, chosen = 0;

// ---------- The timetable ----------
// Dubai times calculated for any date, exactly as prayer_times.py does, so they never run out
const DUBAI = new Coordinates(25.2048, 55.2708), METHOD = CalculationMethod.Dubai();
let published = {}, ramadans = [];
function workOut(day) {
  const [y, m, d] = day.split("-").map(Number), at = v => new Date(+v + 4 * 3600e3).toISOString().slice(11, 16);
  const today = new PrayerTimes(DUBAI, new Date(y, m - 1, d), METHOD), before = new PrayerTimes(DUBAI, new Date(y, m - 1, d - 1), METHOD);
  const row = { tahajjud: at(new SunnahTimes(before).lastThirdOfTheNight) };
  for (const p of ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]) row[p] = published[day]?.[p] || at(today[p]);
  const midnight = Date.parse(day + "T00:00Z"), month = ramadans.findLast(r => r.start <= midnight), n = month ? (midnight - month.start) / DAY + 1 : 0;
  row.ishraq = new Date(Date.parse(`${day}T${row.sunrise}Z`) + 20 * 60e3).toISOString().slice(11, 16);
  row.ramadan = String(month && n <= month.days ? n : 0);
  return row;
}
const times = new Proxy({}, { get: (known, day) => known[day] ??= workOut(day) });
const csvRows = text => { const [head, ...rows] = text.trim().split("\n").map(l => l.split(",")); return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]]))); };

// ---------- What happens at each moment ----------
const AZAN_SECONDS = 260, KHUTBAH_SECONDS = 420;
const letters = s => s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\s،.]/g, "").length;
const thrice = s => s === data.ruku || s === data.sujud;
// How long a line takes to say: the Imam's own recitation where it was measured, otherwise by its length
const say = s => data.seconds[s] ? data.seconds[s] + .4 : data.voice[s] ? data.voice[s][1] * 1.08 + .3 : Math.max(2, letters(s) * (thrice(s) ? 3 : 1) / 9 + 1);
function steps(kind, rakahs, surahs) {
  const s = [["raise", 2, data.takbir], ["stand", say(data.thana), data.thana]];
  for (let r = 1; r <= rakahs; r++) {
    for (const v of data.fatiha) s.push(["stand", say(v), v]);
    if (kind !== "Fard" || r <= 2) for (const [v, secs] of kind === "Taraweeh" ? surahs[r - 1] : data.quran[surahs[r - 1]].map(v => [v, say(v)])) s.push(["stand", secs, v]);
    if (kind.startsWith("Witr") && r === rakahs) s.push(["raise", 2, data.takbir], ["stand", say(data.qunut), data.qunut]);
    s.push(["ruku", say(data.ruku), data.ruku], ["up", say(data.rising.join(" ")), data.rising.join(" ")], ["sujud", say(data.sujud), data.sujud], ["sit", say(data.between), data.between], ["sujud", say(data.sujud), data.sujud]);
    if (r === rakahs || r % 2 === 0) s.push(["sit", say(data.tashahhud), data.tashahhud]);
  }
  s.push(["sit", say(data.salawat), data.salawat], ["sit", say(data.closing), data.closing], ["salamR", 3, data.salam], ["salamL", 3, data.salam]);
  return s;
}
const total = s => s.reduce((sum, x) => sum + x[1], 0);
const talk = (lines, pose = "sit", secs = 0) => lines.map(l => [pose, secs || say(l), l]);

// Tonight's share of the Quran for Taraweeh: 20 rakahs, over the whole month one completion
const TARAWEEH_SECONDS = 3400;
function taraweeh(day) {
  const night = +(times[key(Date.parse(day + "T00:00Z") + DAY)] || {}).ramadan || 1, last = times[key(Date.parse(day + "T00:00Z") + (31 - night) * DAY)], nights = last?.ramadan === "30" ? 30 : 29;
  const edges = data.taraweeh[nights], first = (night - 1) * 20, verse = i => quran ? quran.verses[quran.places[i][0]][quran.places[i][1]] : "…";
  const all = []; for (let i = edges[first]; i < edges[first + 20]; i++) all.push(letters(verse(i)));
  const sum = all.reduce((a, b) => a + b, 0), rakah = r => { const out = []; for (let i = edges[first + r]; i < edges[first + r + 1]; i++) out.push([verse(i), all[i - edges[first]] / sum * TARAWEEH_SECONDS]); return out; };
  return Array.from({ length: 20 }, (_, r) => rakah(r));
}
const counted = list => { const out = []; for (let i = 0; i < list.length;) { let n = 1; while (list[i + n] === list[i]) n++; for (let k = 1; k <= n; k++) out.push(["sit", say(list[i]), list[i], n > 3 ? `${k} of ${n}` : ""]); i += n; } return out; };
let lines = {};
function timeline(prayer, form, day) { return lines[prayer + form + day] ||= build(prayer, form, day); }
function build(prayer, form, day) {
  let share = form === "ramadan isha" ? taraweeh(day) : null, used = 0;
  const out = []; let t = 0;
  const add = (type, label, s, extra = 0) => { const dur = total(s) + extra; out.push({ type, label, steps: s, start: t, dur }); t += dur; };
  const azan = WITH_AZAN.includes(prayer);
  if (azan) {
    add("azan", "calls the adhan", talk(prayer === "fajr" ? data.fajrAzan : data.azan, "call", AZAN_SECONDS / (prayer === "fajr" ? data.fajrAzan : data.azan).length));
    add("rest", "Everyone makes the dua after the adhan", talk([data.answer]));
  }
  for (const [kind, rakahs, listed] of data.forms[form]) {
    const surahs = kind === "Taraweeh" ? share.slice(used, used += rakahs) : listed;
    const led = data.led.includes(kind);
    if (kind === "Fard") {
      if (form === "jumuah") {
        const passage = data.khutbahs[(Date.parse(day + "T00:00Z") / DAY + 719163) % (7 * data.khutbahs.length) / 7 | 0], first = talk([data.praise, ...data.khutbah, ...passage], "stand");
        add("khutbah", "gives the first khutbah", first, Math.max(0, KHUTBAH_SECONDS - total(first)));
        add("khutbahSit", "sits between the two khutbahs", talk([""], "sit", 8));
        add("khutbah", "gives the second khutbah", talk([data.praise, data.salawat, ...data.khutbah2], "stand"));
      }
      add("iqamah", "gives the iqamah", talk(data.iqamah, "stand"));
    }
    if (led) add("led", `leads ${rakahs} rakah ${kind}`, steps(kind, rakahs, surahs), 2);
    else add("solo", `Individually: ${rakahs} rakah ${kind}`, steps(kind, rakahs, surahs), 12);
    if (kind === "Fard") {
      add("rest", "Adhkar after the prayer", counted(data.adhkar));
      if (prayer === "fajr") add("rest", "Morning adhkar", counted(data.morning));
      if (prayer === "asr") add("rest", "Evening adhkar", counted(data.evening));
    }
    if (kind === "Fard") for (let n = 1; n <= data.asmaTimes; n++) add("rest", `The names of Allah, Asma ul Husna, ${n} of ${data.asmaTimes}`, talk(data.asma, "sit"));
    if (kind === "Fard") data.familyDua.forEach(([about, lines]) => add("dua", about, [...talk(lines, "dua"), ["dua", 2, data.ameen]]));
  }
  return { out, dur: t };
}

function formFor(prayer, day) {
  const friday = new Date(day + "T00:00Z").getUTCDay() === 5;
  const next = times[key(Date.parse(day + "T00:00Z") + DAY)];
  if (prayer === "tahajjud" && +times[day].ramadan) return "ramadan tahajjud";
  if (prayer === "isha" && next && +next.ramadan) return "ramadan isha";
  if (friday && prayer === "fajr") return "friday fajr";
  if (friday && prayer === "dhuhr") return "jumuah";
  return prayer;
}
const label = (prayer, form) => form === "jumuah" ? "Jumu'ah" : title(prayer);

function around(t) {                                  // latest prayer started and the next one
  const list = [];
  for (const d of [-1, 0, 1]) {
    const day = key(t + d * DAY), row = times[day];
    if (row) for (const p of ORDER) list.push({ prayer: p, day, at: Date.parse(`${day}T${row[p]}Z`) });
  }
  const i = list.findIndex(x => x.at > t);
  if (i < 0) return {};
  return { last: list[i - 1], next: list[i] };
}
const who = i => i ? data.names[i - 1] : data.imam;
function callerFor(item) {
  const row = log[item.day + item.prayer];
  if (row && row.azan) return [data.imam, ...data.names].indexOf(row.azan);
  return calls % 12;
}

function scene_at(t) {
  let item, form, elapsed, tl;
  if (preview) {
    item = { prayer: preview.prayer, day: key(t) }; form = preview.form; tl = timeline(item.prayer, form, item.day);
    elapsed = (preview.offset + (t - preview.since) / 1000) % tl.dur;
  } else {
    item = around(t).last; if (!item) return null;
    form = formFor(item.prayer, item.day); tl = timeline(item.prayer, form, item.day); elapsed = (t - item.at) / 1000;
  }
  const seg = tl.out.find(s => elapsed >= s.start && elapsed < s.start + s.dur); if (!seg) return null;
  const caller = preview ? preview.caller : callerFor(item), st = elapsed - seg.start;
  // The words of the adhan keep up with that muezzin's recording
  return { seg, t: seg.type === "azan" ? Math.min(seg.dur - .1, st * seg.dur / adhanOf(caller, item.prayer)[1]) : st, st, item, form, caller };
}
function stepAt(s, t) {
  if (t < 0) return ["stand", 0, ""];
  for (const x of s) { if (t < x[1]) return x; t -= x[1]; }
  return ["sit", 0, ""];
}

// Between prayers each one recites Quran from his own place. On every quarter of an hour they finish the
// verse and make the family dua. This is the same sum as quran_blocks() in prayer.py.
const QUARTER = 900;
let ownDua, gap = {};
function gapAt(t) {
  const { last, next } = around(t); if (!last || !next) return null;
  if (gap.at === last.at) return gap;
  const form = formFor(last.prayer, last.day), length = (next.at - last.at) / 1000, begins = data.begins[form], duas = [];
  for (let s = (QUARTER - last.at / 1000 % QUARTER) % QUARTER; s < length; s += QUARTER) if (s > begins && s + data.duaSeconds <= length) duas.push(s);
  return gap = { at: last.at, key: last.day + last.prayer, begins, duas, length, room: length - begins - duas.length * data.duaSeconds };
}
function reciting(t, person) {
  const g = preview ? null : gapAt(t); if (!g) return null;
  const s = (t - g.at) / 1000; if (s < g.begins || g.room <= 0) return null;
  const passed = g.duas.filter(d => d <= s), inDua = passed.length > 0 && s < passed.at(-1) + data.duaSeconds;
  const spent = (inDua ? passed.at(-1) : s) - g.begins - (passed.length - inDua) * data.duaSeconds;
  const share = Math.floor(g.room * (470 + 5 * person) / 6000);
  const before = !progress ? 0 : progress.before[person] + (progress.after === g.key ? 0 : progress.now[person]);
  const count = before + share * spent / g.room, dua = inDua ? stepAt(ownDua, Math.min(s - passed.at(-1), total(ownDua) - .01)) : null;
  const nextDua = g.duas.find(d => d > s), r = { mode: "read", nextDua: nextDua && g.at + nextDua * 1000 };
  if (quran) {
    const at = Math.floor(count) % quran.steps.length; let i = at; while (quran.steps[i] < 0) i--;
    const [surah, n] = quran.places[quran.steps[i]];
    Object.assign(r, { at: i, name: quran.names[surah], verse: n + 1, text: quran.verses[surah][n], done: Math.floor(count / quran.steps.length) });
    if (at > i) {                                      // in sajdah tilawah, with the same duas
      const x = dua || stepAt(ownDua, (count % 1 + at - i - 1) / data.sajdahSteps * (total(ownDua) - .01));
      return Object.assign(r, { mode: "sujud", text: x[2], about: x[3] });
    }
  }
  return dua ? Object.assign(r, { mode: "dua", text: dua[2], about: dua[3] }) : r;
}

// ---------- The voices ----------
const EVERYAYAH = "https://everyayah.com/data/", ALADHAN = "https://cdn.aladhan.com/audio/adhans/";
const RECITERS = [["Abdurrahmaan_As-Sudais_192kbps", "Abdurrahman As-Sudais"], ["Alafasy_128kbps", "Mishary Alafasy"], ["MaherAlMuaiqly128kbps", "Maher Al-Muaiqly"], ["Husary_128kbps", "Mahmoud Al-Husary"], ["Minshawy_Murattal_128kbps", "Mohamed Al-Minshawi"], ["Abdul_Basit_Murattal_192kbps", "Abdul Basit"], ["Saood_ash-Shuraym_128kbps", "Saud Ash-Shuraim"], ["Abu_Bakr_Ash-Shaatree_128kbps", "Abu Bakr Ash-Shaatree"], ["Hudhaify_128kbps", "Ali Al-Hudhaify"], ["Yasser_Ad-Dussary_128kbps", "Yasser Ad-Dussary"], ["Hani_Rifai_192kbps", "Hani Ar-Rifai"], ["Nasser_Alqatami_128kbps", "Nasser Al-Qatami"]];
const ADHANS = [[ALADHAN + "a11-mansour-al-zahrani.mp3", 131.5, "Mansour Al-Zahrani"], [ALADHAN + "a1.mp3", 213.6, "Ahmad Al-Nafees"], [ALADHAN + "a9.mp3", 257, "Mishary Alafasy"], [ALADHAN + "a2.mp3", 237.8, "Hafiz Mustafa Ozcan"], [ALADHAN + "a4.mp3", 215.2, "Mishary Alafasy"], [ALADHAN + "a7.mp3", 242.5, "Mishary Alafasy"]];
const FAJR_ADHAN = ["https://raw.githubusercontent.com/AalianKhan/adhans/master/adhan_fajr.mp3", 242.6, "Fajr adhan recording"];
const adhanOf = (caller, prayer) => prayer === "fajr" ? FAJR_ADHAN : ADHANS[caller % ADHANS.length];
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const player = new Audio(), ahead = new Audio(); player.preload = ahead.preload = "auto";
let listening = null, clip = null, turn = 0, busy = false, lastId = "", cursor = null, handled = 0, queue = [], placeOf = null;
const verseFile = (person, [surah, n]) => `${EVERYAYAH}${RECITERS[person][0]}/${String(surah + 1).padStart(3, "0")}${String(n + 1).padStart(3, "0")}.mp3`;
// The duas are one recorded voice, played a little deeper or higher so that every man sounds different
const TONE = [.93, 1.08, 1.0, .96, 1.13, .98, 1.05, .945, 1.1, 1.02, .97, 1.15];

function interrupt() { turn++; busy = false; clip = null; lastId = ""; cursor = null; queue = []; player.onended = player.onerror = null; player.pause();}
function listen(person) {
  interrupt();
  if (person === null || person === listening) { listening = null; return; }
  chosen = listening = person;
  pump();                                              // inside the tap, or phones refuse to play
  if (!clip?.src) { player.src = SILENCE; player.play().catch(() => {}); }
}
function play(person, item) {
  const mine = ++turn, done = () => { if (mine === turn) { busy = false; pump(); } };
  busy = true; clip = item;
  const place = item.place || (!item.src && placeOf?.get(item.text));
  if (place) { item.src = verseFile(person, place); item.voice = RECITERS[person][1]; }
  const recorded = !item.src && data.voice[item.text]; if (recorded) { item.src = "voice/" + recorded[0]; item.voice = "recorded Arabic voice"; }
  if (item.src) {
    player.onended = done;
    player.onerror = () => {                             // if the main site fails, the same verse from a second one
      const n = place && quran ? quran.places.findIndex(p => p[0] === place[0] && p[1] === place[1]) + 1 : 0;
      if (mine !== turn || !n || item.backup) return setTimeout(done, 1500);
      item.backup = true; item.voice = "Mishary Alafasy"; item.src = `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${n}.mp3`; player.src = item.src; player.play().catch(() => {});
    };
    player.src = item.src;
    player.preservesPitch = player.mozPreservesPitch = player.webkitPreservesPitch = !recorded; player.defaultPlaybackRate = player.playbackRate = recorded ? TONE[person] : 1;
    if (item.from > 3) player.onloadedmetadata = () => { if (mine === turn && item.from < player.duration) player.currentTime = item.from; }; else player.onloadedmetadata = null;
    player.play().catch(error => { if (mine === turn && error.name === "NotAllowedError") listen(null); });
    return;
  }
  setTimeout(done, item.text ? say(item.text) * 1000 : 500);   // a line with no recording passes in silence
}
function pump() {
  if (listening === null || busy || !data) return;
  const t = now(), i = listening, s = scene_at(t);
  if (s) {
    cursor = null; queue = [];
    if (s.seg.type === "azan") {
      const id = "azan" + s.item.day + s.item.prayer; if (id === lastId) return;
      const [src, , voice] = adhanOf(s.caller, s.item.prayer); lastId = id; return play(s.caller, { src, voice, from: s.st });
    }
    // In congregation everyone hears the one who leads; otherwise each man has his own voice
    const speaker = ["led", "khutbah", "khutbahSit", "dua"].includes(s.seg.type) ? 0 : s.seg.type === "iqamah" ? s.caller : i;
    const at = s.t - (s.seg.type === "solo" ? (i * 5 % 12) * .95 : 0); let n = 0, left = at;
    while (n < s.seg.steps.length && left >= s.seg.steps[n][1]) left -= s.seg.steps[n++][1];
    const id = `${s.seg.start}:${n}`; if (at < 0 || !s.seg.steps[n] || id === lastId) return;
    lastId = id; const text = s.seg.steps[n][2]; if (text && text !== "…") play(speaker, { text });
    return;
  }
  const r = reciting(t, i); if (!r || !quran) return;
  const g = gapAt(t), passed = g.duas.filter(d => d <= (t - g.at) / 1000).length;
  const makeDua = (mode, from = 0) => ownDua.slice(from).map(([, , text, about]) => ({ text, about, mode }));
  if (cursor === null) {                               // start with what he is on right now
    cursor = r.at; handled = passed; queue = [];
    if (r.mode === "dua") queue = makeDua("dua", ownDua.findIndex(x => x[2] === r.text && x[3] === r.about));
  }
  if (!queue.length && passed > handled) { handled = passed; queue = makeDua("dua"); }   // the verse is finished, so now the dua
  if (!queue.length) {
    cursor %= quran.steps.length; const step = quran.steps[cursor];
    if (step < 0) { const say3 = text => ({ text, mode: "sujud", about: "tasbih" }); queue = [say3(data.takbir), say3(data.sujud), ...makeDua("sujud"), say3(data.takbir)]; cursor += data.sajdahSteps; }
    else {
      const place = quran.places[step];
      if (!place[1] && place[0] && place[0] !== 8) queue.push({ place: [0, 0], shows: place, mode: "read" });
      queue.push({ place, shows: place, mode: "read" }); cursor++;
      const next = quran.steps[cursor % quran.steps.length]; if (next >= 0) ahead.src = verseFile(i, quran.places[next]);
    }
  }
  play(i, queue.shift());
}
// What a man is doing between prayers. The one being listened to follows his own voice.
function doing(t, person) {
  const r = reciting(t, person); if (!r || person !== listening || !clip?.mode || !quran) return r;
  const seen = clip.shows && { name: quran.names[clip.shows[0]], verse: clip.shows[1] + 1, text: quran.verses[clip.place[0]][clip.place[1]] };
  return { ...r, mode: clip.mode, text: clip.text, about: clip.about, ...seen };
}

// ---------- The picture ----------
const SPOTS = [[0, -2.7]];
[4, 4, 3].forEach((n, row) => { for (let i = 0; i < n; i++) SPOTS.push([(i - (n - 1) / 2) * .92, -.35 + row * 1.75]); });
const SKY = { night: ["#0b1630", "#23365e"], dawn: ["#3a4f86", "#e9a48a"], day: ["#4b93cf", "#cfe4ee"], dusk: ["#3b3f78", "#e58a62"] };
function daylight(t) {
  const row = times[key(t)]; if (!row) return ["day", "day", 0, 1];
  const at = p => Date.parse(`${key(t)}T${row[p]}Z`), M = 60e3;
  const marks = [[at("fajr") - 20 * M, "night", .05], [at("sunrise") - 10 * M, "dawn", .4], [at("sunrise") + 50 * M, "day", 1], [at("maghrib") - 60 * M, "day", 1], [at("maghrib"), "dusk", .45], [at("maghrib") + 50 * M, "night", .05]];
  if (t <= marks[0][0] || t >= marks[5][0]) return ["night", "night", 0, .05];
  const i = marks.findIndex(m => m[0] > t) - 1, f = (t - marks[i][0]) / (marks[i + 1][0] - marks[i][0]);
  return [marks[i][1], marks[i + 1][1], f, marks[i][2] + (marks[i + 1][2] - marks[i][2]) * f];
}

// What the screen on the wall shows
function wallDisplay(t) {
  const { next } = around(t); if (!next) return { t, name: "", clock: clock(t), day: "", hijri: "", rows: [], next: "", left: "", caller: "" };
  const left = Math.ceil((next.at - t) / 1000), pad = n => String(n).padStart(2, "0"), today = key(t), real = new Date(t);
  const date = (calendar, o) => new Intl.DateTimeFormat("en-GB" + calendar, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", ...o }).format(real);
  return {
    t, name: "Mosque of Ibn Azhar and Naseem", clock: clock(t) + ":" + pad(real.getUTCSeconds()), day: date("", { weekday: "long" }), hijri: date("-u-ca-islamic-umalqura"),
    rows: ORDER.map(p => [label(p, formFor(p, today)), times[today][p], next.day === today && next.prayer === p]), next: label(next.prayer, formFor(next.prayer, next.day)),
    left: `${pad(left / 3600 | 0)}:${pad((left / 60 | 0) % 60)}:${pad(left % 60)}`, caller: WITH_AZAN.includes(next.prayer) ? `Adhan by ${who(calls % 12)}` : "",
  };
}
function stage() {
  const canvas = $("scene"), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .86;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, .1, 80); scene.background = new THREE.Color("#1a1410");
  window.gl = renderer;
  const room = new THREE.PMREMGenerator(renderer); scene.environment = room.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .32;
  const hemi = new THREE.HemisphereLight("#fff4e2", "#6d3a34", 1), sun = new THREE.DirectionalLight("#fff", 1);
  sun.position.set(-4.5, 10, 5.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 22 }); sun.shadow.normalBias = .03; sun.shadow.bias = -.0005;
  const glow = new THREE.PointLight("#ffca85", 1, 22, 1.4), front = new THREE.PointLight("#ffc177", 1, 9, 1.6); glow.position.set(0, 4.6, .2); front.position.set(0, 2.6, -4.2); scene.add(hemi, sun, glow, front);
  const mosque = makeMosque(scene, data.wall), men = makePeople(scene, data.people, [data.imam, ...data.names], SPOTS);
  let angle = .3, lift = .2, zoom = 1, drag = null;
  const fingers = new Map(); let pinch = 0;
  canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e); drag = [e.clientX, e.clientY]; pinch = 0; });
  canvas.addEventListener("pointermove", e => {
    if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, e);
    if (fingers.size === 2) { const [p, q] = [...fingers.values()], gap = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (pinch) zoom = Math.min(1.5, Math.max(.45, zoom * pinch / gap)); pinch = gap; return; }
    angle -= (e.clientX - drag[0]) * .006; lift = Math.min(1.25, Math.max(-.02, lift + (e.clientY - drag[1]) * .004)); drag = [e.clientX, e.clientY];
    angle = Math.min(1.45, Math.max(-1.45, angle));
  });
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, e => { fingers.delete(e.pointerId); pinch = 0; const f = [...fingers.values()][0]; if (f) drag = [f.clientX, f.clientY]; });
  let tap = null;                                      // tap a man to follow his recitation
  canvas.addEventListener("pointerdown", e => { tap = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", e => {
    if (!tap || Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 8) return;
    const box = canvas.getBoundingClientRect(); let best = 60, hit = -1;
    men.forEach((m, i) => { const v = m.at().project(camera), gap = Math.hypot((v.x + 1) / 2 * box.width - e.clientX + box.left, (1 - v.y) / 2 * box.height - e.clientY + box.top); if (gap < best) { best = gap; hit = i; } });
    if (hit >= 0) { listen(hit); words(now()); }
  });
  canvas.addEventListener("wheel", e => { e.preventDefault(); zoom = Math.min(1.5, Math.max(.45, zoom * Math.exp(e.deltaY * .001))); }, { passive: false });
  let lastSky = "", sharp = 2, pace = 1 / 60, frames = 0;
  return (t, dt) => {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, sharp);
    // On a slow phone, draw fewer pixels rather than move in jerks
    pace += ((dt || .016) - pace) * .03; if (++frames > 120) { frames = 0; if (pace > 1 / 24 && sharp > 1) sharp = Math.max(1, sharp - .35); }
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); }
    const aspect = w / h; camera.aspect = aspect;
    const dist = Math.max(8.6, 7.9 / Math.min(aspect, 1)) * zoom;
    camera.position.set(Math.sin(angle) * Math.cos(lift) * dist, 1.35 + Math.sin(lift) * dist, .3 + Math.cos(angle) * Math.cos(lift) * dist); camera.lookAt(0, 2.3 - lift * 2.2, -.6);
    camera.updateProjectionMatrix();
    const [s1, s2, f, light] = daylight(t), skyKey = s1 + s2 + f.toFixed(2);
    if (skyKey !== lastSky) {
      lastSky = skyKey; mosque.glass.color.set(SKY[s1][1]).lerp(new THREE.Color(SKY[s2][1]), f).multiplyScalar(.6 + light * .5);
      hemi.intensity = .75 + light * .75; hemi.color.set("#ffe2b8").lerp(new THREE.Color("#ffffff"), light); sun.intensity = .9 + light * 1.1; sun.color.set("#ffd9a3").lerp(new THREE.Color("#fff6e8"), light); glow.intensity = 34 - 16 * light; front.intensity = 9 - 4 * light; mosque.halo.opacity = .85 - light * .35;
    }
    mosque.tick(wallDisplay(t));
    const s = scene_at(t), k = 1 - Math.exp(-dt * 5);
    men.forEach((update, i) => {
      const r = s ? null : doing(t, i);
      let pose = r ? r.mode : "sit", place = [SPOTS[i][0], SPOTS[i][1], 0], facing = 0;
      if (s) {
        const { seg, t: st } = s;
        if (seg.type === "azan" && i === s.caller) pose = "call";
        if (seg.type === "iqamah") pose = "stand";
        if (seg.type === "dua") pose = "dua";
        if (seg.type === "led") pose = stepAt(seg.steps, st - (i ? .7 + (i % 4) * .08 : 0))[0];
        if (seg.type === "solo") pose = stepAt(seg.steps, st - (i * 5 % 12) * .95)[0];
        if (seg.type.startsWith("khutbah") && !i) { place = [MINBAR[0], MINBAR[1] - .1, MINBAR[2]]; facing = Math.PI; pose = seg.type === "khutbah" ? "up" : "sit"; }
      }
      update(pose, place, facing, k, t);
    });
    renderer.render(scene, camera);
  };
}

// ---------- Words around the picture ----------
const clock = ms => new Date(ms).toISOString().slice(11, 16);
let shownDay = "";
function words(t) {
  const { last, next } = around(t); if (!next) { $("state").textContent = "The timetable has ended. It needs extending."; return; }
  // While a prayer is on and not yet recorded, its own adhan has used up one turn
  const s0 = !preview && last && WITH_AZAN.includes(last.prayer) && !log[last.day + last.prayer] && t - last.at < 20 * 60e3;
  const left = Math.ceil((next.at - t) / 1000), pad = n => String(n).padStart(2, "0");
  $("nextName").textContent = `${label(next.prayer, formFor(next.prayer, next.day))} at ${clock(next.at)}`;
  $("by").textContent = WITH_AZAN.includes(next.prayer) ? `Adhan by ${who((calls + (s0 ? 1 : 0)) % 12)}` : "";
  $("count").textContent = `${pad(left / 3600 | 0)}:${pad((left / 60 | 0) % 60)}:${pad(left % 60)}`;
  $("clock").textContent = new Date(t).toISOString().slice(11, 19);
  const s = scene_at(t);
  let state, arabic = "", hint = "";
  if (s) {
    const { seg } = s, imam = ["led", "khutbah", "khutbahSit"].includes(seg.type);
    state = imam ? `${data.imam} ${seg.label}` : ["azan", "iqamah"].includes(seg.type) ? `${who(s.caller)} ${seg.label}` : seg.type === "dua" ? `${data.imam} makes dua: ${seg.label}` : seg.label;
    if (seg.type !== "solo") { const step = stepAt(seg.steps, s.t); arabic = step[2]; if (step[3]) state += `, ${step[3]}`; }
    else if (listening !== null) arabic = clip?.text || (clip?.place && quran ? quran.verses[clip.place[0]][clip.place[1]] : "");
  } else {
    const r = doing(t, chosen), name = who(chosen);
    if (!r) state = "Everyone has finished praying";
    else if (r.mode === "dua") state = `Everyone makes dua: ${r.about}`;
    else if (r.mode === "sujud") state = `${name} in sajdah tilawah, making dua: ${r.about}`;
    else state = r.name ? `${name} recites ${r.name}, verse ${r.verse}` : "Everyone recites Quran individually";
    if (r) { arabic = r.text || ""; hint = `${r.nextDua ? `Next dua at ${clock(r.nextDua)}` : "They recite until the adhan"}${r.done ? `. Quran completed ${r.done === 1 ? "once" : r.done + " times"}` : ""}`; }
  }
  if ($("state").textContent !== state) $("state").textContent = state;
  if ($("arabic").textContent !== arabic) $("arabic").textContent = arabic;
  $("arabic").className = arabic.length > 90 ? "long" : "";
  if (!hint) hint = s && s.seg.type === "solo" && listening !== null ? `Listening to ${who(listening)}` : "Tap anyone to hear him";
  $("hint").textContent = hint + (listening !== null && clip?.voice ? `. Voice: ${clip.voice}` : "");
  const sound = listening === null ? `Listen to ${who(chosen)}` : "Stop sound"; if ($("sound").textContent !== sound) $("sound").textContent = sound; $("mode").hidden = !preview;
  const today = key(t), mark = today + (last ? last.prayer + last.day : "");
  if (mark !== shownDay && times[today]) {
    shownDay = mark;
    $("times").replaceChildren(...ORDER.map(p => { const li = document.createElement("li"), b = document.createElement("b"); li.textContent = label(p, formFor(p, today)); b.textContent = times[today][p]; li.append(b); if (last && last.day === today && last.prayer === p) li.className = "on"; return li; }));
  }
}
async function readLog() {
  const found = {}; let count = 0, latest = null;
  const end = new Date(now()), month = back => new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - back, 1)).toISOString().slice(0, 7), months = [month(1), month(0)];
  try {
    const files = await Promise.all(months.map(async m => { const r = await fetch(LOG + m + ".csv"); if (r.status === 404) return ""; if (!r.ok) throw Error(r.status); return r.text(); }));
    for (const line of files.join("\n").split("\n")) {
      const [date, prayer, due, began, prayed, azan] = line.split(","); if (!/^\d{4}-/.test(date)) continue;
      found[date + prayer] = latest = { date, prayer, due, began, prayed, azan }; if (WITH_AZAN.includes(prayer)) count++;
    }
    log = found; calls = count;
    const place = await fetch(LOG + "quran.json"); if (place.ok) { progress = await place.json(); if (progress.azans) calls = progress.azans; }
    $("record").textContent = latest ? `Last recorded on GitHub: ${title(latest.prayer)}, due ${latest.due.slice(0, 5)}, began ${latest.began.slice(0, 5)}, ${latest.prayed} prayed` : "Nothing recorded on GitHub yet";
  } catch { $("record").textContent = "The GitHub record could not be loaded"; }
}

function show(view) {
  for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", b.dataset.view === view);
  interrupt();
  if (view === "live") { preview = null; return pump(); }
  const [prayer, form, type] = { adhan: ["dhuhr", "dhuhr", "azan"], sunnah: ["dhuhr", "dhuhr", "solo"], salah: ["dhuhr", "dhuhr", "led"], khutbah: ["dhuhr", "jumuah", "khutbah"], dua: ["dhuhr", "dhuhr", "dua"] }[view];
  preview = { prayer, form, since: now(), caller: calls % 12, offset: timeline(prayer, form, key(now())).out.find(s => s.type === type).start };
  pump();
}

async function start() {
  const [d, voice, people, official, months] = await Promise.all([fetch("data.json").then(r => r.json()), fetch("voice.json").then(r => r.json()), fetch("people.json").then(r => r.json()), fetch("published.csv").then(r => r.text()), fetch("ramadan.csv").then(r => r.text()), document.fonts.load("600 20px 'Reem Kufi'"), document.fonts.load("400 20px 'Reem Kufi'"), document.fonts.load("20px Amiri", "الله")]);
  data = d; data.voice = voice; data.people = people; ownDua = d.familyDua.flatMap(([about, texts]) => [...texts.map(x => ["dua", say(x), x, about]), ["dua", 2, d.ameen, about]]);
  published = Object.fromEntries(csvRows(official).map(r => [r.date, r])); ramadans = csvRows(months).map(r => ({ start: Date.parse(r.start + "T00:00Z"), days: +r.days }));
  $("sound").addEventListener("click", () => { listen(listening === null ? chosen : null); words(now()); });
  setInterval(pump, 150);
  $("views").addEventListener("click", e => e.target.dataset.view && show(e.target.dataset.view));
  fetch("quran.json").then(r => r.json()).then(q => { 
    const places = [], steps = [], sajdahs = new Set(data.sajdahs.map(String));
    q.verses.forEach((verses, surah) => verses.forEach((_, n) => { steps.push(places.length); places.push([surah, n]); if (sajdahs.has(`${surah + 1},${n + 1}`)) for (let i = 0; i < data.sajdahSteps; i++) steps.push(-1); }));
    placeOf = new Map(); places.forEach(p => { const text = q.verses[p[0]][p[1]]; if (!placeOf.has(text)) placeOf.set(text, p); });
    quran = { ...q, places, steps }; lines = {};       // Taraweeh can show its verses now
   });
  let draw = null;
  try { draw = stage(); } catch (error) { console.error(error); $("nogl").hidden = false; }
  if (query.has("still")) {                            // for checking one moment without the animation
    const v = query.get("view"); if (v) { show(v); preview.offset += +query.get("still"); }
    const t = now(); words(t); for (let i = 0; i < 2; i++) draw(t, 60); window.ready = true; return;
  }
  window.mosque = { times, info: () => window.gl?.info.render, audio: () => ({ listening, clip, queue: queue.length, cursor, busy, playing: !player.paused, time: player.currentTime }), reciting, begins: () => Object.fromEntries(Object.keys(data.forms).map(f => [f, Math.ceil(timeline(ORDER.find(p => f.endsWith(p)) || "dhuhr", f, f === "ramadan isha" ? "2027-02-12" : "2027-01-01").dur)])), dua: total(ownDua), quran: () => quran };
  show("live"); await Promise.race([readLog(), new Promise(r => setTimeout(r, 2500))]); setInterval(readLog, 5 * 60e3);
  let before = performance.now(), spoke = 0;
  const loop = ts => { const dt = Math.min(.1, (ts - before) / 1000); before = ts; const t = now(); if (draw) draw(t, Math.max(dt, 0)); if (ts - spoke > 200) { spoke = ts; words(t); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
start().catch(error => { console.error(error); $("state").textContent = "The page could not load. Please refresh."; });
