// The 3D view of Sheikh Imam and the 11 Abdallahs. Built into web/app.js with esbuild.
import * as THREE from "three";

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

let data, times = {}, log = {}, calls = 0, preview = null, quran = null, progress = null, chosen = 0;

// ---------- What happens at each moment ----------
const AZAN_SECONDS = 260;
const letters = s => s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\s،.]/g, "").length;
const thrice = s => s === data.ruku || s === data.sujud;
// How long a line takes to say: the Imam's own recitation where it was measured, otherwise by its length
const say = s => data.seconds[s] ? data.seconds[s] + .4 : Math.max(2, letters(s) * (thrice(s) ? 3 : 1) / 9 + 1);
function steps(kind, rakahs, surahs) {
  const s = [["raise", 2, data.takbir], ["stand", say(data.thana), data.thana]];
  for (let r = 1; r <= rakahs; r++) {
    for (const v of data.fatiha) s.push(["stand", say(v), v]);
    if (kind !== "Fard" || r <= 2) for (const v of surahs ? data.quran[surahs[r - 1]] : ["…", "…", "…", "…"]) s.push(["stand", v === "…" ? 8 : say(v), v]);
    if (kind.startsWith("Witr") && r === rakahs) s.push(["raise", 2, data.takbir], ["stand", say(data.qunut), data.qunut]);
    s.push(["ruku", say(data.ruku), data.ruku], ["up", say(data.rising.join(" ")), data.rising.join(" ")], ["sujud", say(data.sujud), data.sujud], ["sit", say(data.between), data.between], ["sujud", say(data.sujud), data.sujud]);
    if (r === rakahs || r % 2 === 0) s.push(["sit", say(data.tashahhud), data.tashahhud]);
  }
  s.push(["sit", say(data.salawat), data.salawat], ["sit", say(data.closing), data.closing], ["salamR", 3, data.salam], ["salamL", 3, data.salam]);
  return s;
}
const total = s => s.reduce((sum, x) => sum + x[1], 0);
const talk = (lines, pose = "sit", secs = 0) => lines.map(l => [pose, secs || say(l), l]);

const lines = {};
function timeline(prayer, form) { return lines[prayer + form] ||= build(prayer, form); }
function build(prayer, form) {
  const out = []; let t = 0;
  const add = (type, label, s, extra = 0) => { const dur = total(s) + extra; out.push({ type, label, steps: s, start: t, dur }); t += dur; };
  const azan = WITH_AZAN.includes(prayer);
  if (azan) {
    add("azan", "calls the adhan", talk(prayer === "fajr" ? data.fajrAzan : data.azan, "call", AZAN_SECONDS / (prayer === "fajr" ? data.fajrAzan : data.azan).length));
    add("rest", "Everyone makes the dua after the adhan", talk([data.answer]));
  }
  for (const [kind, rakahs, surahs] of data.forms[form]) {
    const led = data.led.includes(kind);
    if (kind === "Fard") {
      if (form === "jumuah") {
        add("khutbah", "gives the first khutbah", talk([data.praise, ...data.khutbah], "stand"));
        add("khutbahSit", "sits between the two khutbahs", talk([""], "sit", 8));
        add("khutbah", "gives the second khutbah", talk([data.praise, data.salawat, ...data.khutbah2], "stand"));
      }
      add("iqamah", "gives the iqamah", talk(data.iqamah, "stand"));
    }
    if (led) add("led", `leads ${rakahs} rakah ${kind}`, steps(kind, rakahs, surahs), 2);
    else add("solo", `Individually: ${rakahs} rakah ${kind}`, steps(kind, rakahs, surahs), 12);
    if (kind === "Fard") add("rest", "Adhkar after the prayer", talk(data.adhkar));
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
    item = { prayer: preview.prayer, day: key(t) }; form = preview.form; tl = timeline(item.prayer, form);
    elapsed = (preview.offset + (t - preview.since) / 1000) % tl.dur;
  } else {
    item = around(t).last; if (!item) return null;
    form = formFor(item.prayer, item.day); tl = timeline(item.prayer, form); elapsed = (t - item.at) / 1000;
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
const arabicVoice = () => window.speechSynthesis?.getVoices().find(v => /^ar/i.test(v.lang));

function interrupt() { turn++; busy = false; clip = null; lastId = ""; cursor = null; queue = []; player.onended = player.onerror = null; player.pause(); window.speechSynthesis?.cancel(); }
function listen(person) {
  interrupt();
  if (person === null || person === listening) { listening = null; return; }
  chosen = listening = person;
  pump();                                              // inside the tap, or phones refuse to play
  if (clip?.src) window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
  else { player.src = SILENCE; player.play().catch(() => {}); }
}
function play(person, item) {
  const mine = ++turn, done = () => { if (mine === turn) { busy = false; pump(); } };
  busy = true; clip = item;
  const place = item.place || (!item.src && placeOf?.get(item.text));
  if (place) { item.src = verseFile(person, place); item.voice = RECITERS[person][1]; }
  if (item.src) {
    player.onended = done; player.onerror = () => setTimeout(done, 1500); player.src = item.src;
    if (item.from > 3) player.onloadedmetadata = () => { if (mine === turn && item.from < player.duration) player.currentTime = item.from; }; else player.onloadedmetadata = null;
    player.play().catch(error => { if (mine === turn && error.name === "NotAllowedError") listen(null); });
    return;
  }
  const voice = arabicVoice(), text = thrice(item.text) ? Array(3).fill(item.text).join("، ") : item.text;
  if (!voice || !text) { item.voice = "no Arabic voice on this device"; setTimeout(done, text ? say(item.text) * 1000 : 500); return; }
  const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang; item.voice = "your device's Arabic voice";
  u.pitch = .62 + (person * 5 % 12) * .05; u.rate = .82 + (person * 7 % 12) * .018;   // so each man sounds different
  u.onend = u.onerror = done; setTimeout(done, say(item.text) * 2500 + 4000);          // some browsers forget to say when they finish
  speechSynthesis.speak(u);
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

// ---------- The men ----------
// Joints in one side plane: [towards the qibla, height, sideways]
const P = {
  stand: { foot: [0, .07, .1], knee: [.02, .48, .1], hip: [0, .92, .08], neck: [0, 1.4, 0], head: [.03, 1.62, 0], elbow: [.03, 1.12, .27], hand: [.24, 1.14, .04] },
  ruku: { foot: [0, .07, .11], knee: [-.03, .48, .11], hip: [-.14, .92, .08], neck: [.42, 1.0, 0], head: [.64, 1.0, 0], elbow: [.3, .74, .22], hand: [.06, .53, .13] },
  sujud: { foot: [-.44, .09, .11], knee: [.02, .1, .12], hip: [-.12, .56, .09], neck: [.4, .32, 0], head: [.58, .15, 0], elbow: [.4, .2, .27], hand: [.62, .05, .22] },
  sit: { foot: [-.34, .08, .12], knee: [.24, .12, .16], hip: [-.2, .27, .08], neck: [-.13, .78, 0], head: [-.09, 1.0, 0], elbow: [-.04, .5, .26], hand: [.18, .27, .15] },
};
P.dua = { ...P.sit, elbow: [.12, .58, .26], hand: [.3, .84, .11] };
P.read = { ...P.sit, head: [-.03, .985, 0], elbow: [.06, .5, .25], hand: [.27, .5, .13] };
P.up = { ...P.stand, elbow: [.02, 1.12, .27], hand: [.05, .84, .25] };
P.raise = { ...P.stand, elbow: [.1, 1.16, .34], hand: [.08, 1.52, .21] };
P.call = { ...P.stand, elbow: [.12, 1.42, .4], hand: [.03, 1.62, .15] };
const TURN = { salamR: -1, salamL: 1 };
const JOINTS = Object.keys(P.stand);
const BONES = [["hip", "neck", .175, .165], ["hip", "knee", .165, .14], ["knee", "foot", .14, .085], ["neck", "elbow", .085, .07], ["elbow", "hand", .075, .085]];
const CLOTH = [["hip", "knee", .2, .19], ["knee", "foot", .19, .15]];   // the kandoora across both legs

const SPOTS = [[0, -2.7]];
[4, 4, 3].forEach((n, row) => { for (let i = 0; i < n; i++) SPOTS.push([(i - (n - 1) / 2) * .92, -.35 + row * 1.75]); });
const MINBAR = [2.05, -3.35, .84];
const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();

function nameplate(first, second) {
  const c = document.createElement("canvas"); c.width = 320; c.height = 120;
  const g = c.getContext("2d"); g.textAlign = "center"; g.lineJoin = "round"; g.strokeStyle = "rgba(12,20,34,.85)"; g.fillStyle = "#fff";
  g.font = "400 32px 'Reem Kufi'"; g.lineWidth = 8; g.strokeText(first, 160, 40); g.fillText(first, 160, 40);
  g.font = "600 52px 'Reem Kufi'"; g.lineWidth = 10; g.strokeText(second, 160, 94); g.fillText(second, 160, 94);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); s.scale.set(.88, .33, 1); s.renderOrder = 5;
  return s;
}
function man(i, scene) {
  const robe = new THREE.MeshLambertMaterial({ color: "#f8f7f3" });
  const skin = new THREE.MeshLambertMaterial({ color: ["#b98560", "#a06f4c", "#c79873", "#8a5c3f"][i % 4] });
  const cap = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  const g = new THREE.Group(), parts = [];
  const mesh = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  for (const [from, to, r1, r2] of BONES) for (const side of from === "hip" && to === "neck" ? [0] : [-1, 1]) {
    parts.push({ from, to, side, o: mesh(new THREE.CylinderGeometry(r2, r1, 1, 12), robe), ends: [[from, r1], [to, r2]].map(([j, r]) => [j, mesh(new THREE.SphereGeometry(j === "foot" ? .07 : r, 12, 8), j === "foot" ? skin : robe)]) });
  }
  for (const [from, to, r1, r2] of CLOTH) parts.push({ from, to, side: 0, o: mesh(new THREE.CylinderGeometry(r2, r1, 1, 16), robe), ends: [[from, r1], [to, r2]].map(([j, r]) => [j, mesh(new THREE.SphereGeometry(r, 14, 10), robe)]) });
  const tassel = mesh(new THREE.CylinderGeometry(.008, .016, .24, 8), new THREE.MeshLambertMaterial({ color: "#d8d2c4" }));
  const hands = [-1, 1].map(side => [side, mesh(new THREE.SphereGeometry(.058, 10, 8), skin)]);
  const skirt = mesh(new THREE.CylinderGeometry(.185, .235, 1, 20), robe), chest = mesh(new THREE.SphereGeometry(.2, 16, 12), robe);
  const head = new THREE.Group(); g.add(head);
  const skull = mesh(new THREE.SphereGeometry(.125, 18, 14), skin), kufi = mesh(new THREE.SphereGeometry(.134, 18, 10, 0, 7, 0, 1.45), cap), nose = mesh(new THREE.SphereGeometry(.026, 8, 6), skin);
  nose.position.set(0, -.01, -.13); head.add(skull, kufi, nose);
  const book = new THREE.Group(); g.add(book);
  for (const side of [-1, 1]) {
    const cover = mesh(new THREE.BoxGeometry(.17, .012, .24), new THREE.MeshLambertMaterial({ color: "#1c6b4a" })), page = mesh(new THREE.BoxGeometry(.155, .016, .22), new THREE.MeshLambertMaterial({ color: "#fffdf4" }));
    page.position.y = .008; const half = new THREE.Group(); half.add(cover, page); half.position.x = side * .08; half.rotation.z = side * .22; book.add(half);
  }
  let shawl = null;
  if (!i) {                                            // the Imam wears a ghutra with his kandoora
    shawl = mesh(new THREE.SphereGeometry(.25, 18, 10, 0, 7, 0, 1.6), cap);
    const drape = mesh(new THREE.CylinderGeometry(.138, .2, .27, 18, 1, true, -1.95, 3.9), new THREE.MeshLambertMaterial({ color: "#ffffff", side: THREE.DoubleSide })), agal = mesh(new THREE.TorusGeometry(.132, .014, 8, 24), new THREE.MeshLambertMaterial({ color: "#17181c" }));
    drape.position.y = -.12; agal.rotation.x = Math.PI / 2; agal.position.y = .05; head.add(drape, agal);
  }
  const [first, second] = who(i).split(" "), plate = nameplate(first, second); scene.add(plate);
  scene.add(g);
  const cur = JSON.parse(JSON.stringify(P.sit)), pos = [SPOTS[i][0], SPOTS[i][1], 0]; let yaw = 0, turn = 0;
  return Object.assign(function update(pose, place, facing, k) {
    const want = P[pose] || P.sit;
    for (const j of JOINTS) for (let n = 0; n < 3; n++) cur[j][n] += (want[j][n] - cur[j][n]) * k;
    for (let n = 0; n < 3; n++) pos[n] += (place[n] - pos[n]) * k * .6;
    yaw += (facing - yaw) * k * .6; turn += ((TURN[pose] || 0) * 1.15 - turn) * k;
    const at = (j, side, v) => v.set(cur[j][2] * side, cur[j][1], -cur[j][0]);
    const shoulder = (j, side, v) => { at(j, side, v); if (j === "neck" && side) { v.x += side * .15; v.y -= .04; } return v; };
    for (const p of parts) {
      shoulder(p.from, p.side, a); shoulder(p.to, p.side, b); d.subVectors(b, a); const len = d.length();
      p.o.position.addVectors(a, b).multiplyScalar(.5); p.o.scale.set(1, len, 1); p.o.quaternion.setFromUnitVectors(up, d.normalize());
      p.ends[0][1].position.copy(a); p.ends[1][1].position.copy(b);
    }
    // The robe hangs to the ankles while the legs are straight and folds away in sujud and sitting
    at("hip", 0, a); at("foot", 0, b); d.subVectors(a, b); const drop = d.length(), hang = Math.min(1, Math.max(.01, (drop - .55) / .25));
    skirt.position.addVectors(a, b).multiplyScalar(.5); skirt.scale.set(hang * (.95 + cur.foot[2] * 1.5), drop, hang * .85); skirt.quaternion.setFromUnitVectors(up, d.normalize()); skirt.visible = hang > .3;
    at("neck", 0, a); at("hip", 0, b); d.subVectors(a, b).normalize(); chest.position.copy(a).addScaledVector(d, -.1); chest.scale.set(1.18, .8, .8); chest.quaternion.setFromUnitVectors(up, d);
    book.visible = pose === "read"; book.position.set(0, cur.hand[1] + .06, -cur.hand[0] - .06); book.rotation.x = .55;
    tassel.position.copy(a).addScaledVector(d, -.16); tassel.position.addScaledVector(b.set(0, d.z, -d.y), .185); tassel.quaternion.setFromUnitVectors(up, d);
    for (const [side, o] of hands) at("hand", side, o.position);
    at("head", 0, head.position);
    const tilt = Math.min(1, Math.max(0, (cur.head[0] - cur.neck[0]) / .22)) * 1.35 + (pose === "read" ? .3 : 0);
    head.rotation.set(-tilt, turn, 0, "YXZ");
    if (shawl) { at("neck", 0, shawl.position); shawl.position.y -= .06; at("neck", 0, a); at("hip", 0, b); shawl.quaternion.setFromUnitVectors(up, a.sub(b).normalize()); }
    g.position.set(pos[0], pos[2], pos[1]); g.rotation.y = yaw;
    plate.position.set(pos[0], pos[2] + Math.max(cur.head[1], cur.hip[1]) + .27, pos[1] - (yaw > 1 ? -1 : 1) * cur.head[0]);
  }, { at: () => a.set(pos[0], pos[2] + cur.neck[1], pos[1]) });
}

// ---------- The masjid ----------
function masjid(scene) {
  const M = c => new THREE.MeshLambertMaterial({ color: c });
  const add = (geo, m, x, y, z, shadow = false) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; o.castShadow = shadow; scene.add(o); return o; };
  const stone = M("#d9d3c8"), pale = M("#ebe7de"), tile = M("#1c7f82"), wood = M("#6b4329"), line = M("#e2c9b4"), carpet = M("#7a2231");
  add(new THREE.BoxGeometry(140, .1, 140), M("#b9b4aa"), 0, -.09, 4);
  add(new THREE.BoxGeometry(5.6, .06, 8.3), carpet, 0, -.025, .25);
  for (const z of [-2.7, -.35, 1.4, 3.15]) add(new THREE.BoxGeometry(z < -1 ? 1.1 : 5.2, .01, .05), line, 0, .01, z + .52);
  for (const x of [-2.68, 2.68]) add(new THREE.BoxGeometry(.06, .01, 8.1), line, x, .01, .25);
  const arch = (w, h, r = w / 2) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h); s.quadraticCurveTo(-w / 2, h + r * .9, 0, h + r * 1.35); s.quadraticCurveTo(w / 2, h + r * .9, w / 2, h); s.lineTo(w / 2, 0); return s; };
  const wall = new THREE.Shape(); wall.moveTo(-7, 0); wall.lineTo(-7, 4.1); wall.lineTo(7, 4.1); wall.lineTo(7, 0);
  const cut = (x, w, h) => { const p = new THREE.Path(arch(w, h).getPoints(16).map(v => new THREE.Vector2(v.x + x, v.y + .001))); wall.holes.push(p); };
  cut(0, 1.7, 1.7); for (const x of [-5.4, -3.3, 3.75, 5.75]) cut(x, 1.15, 1.75);
  const W = add(new THREE.ExtrudeGeometry(wall, { depth: .45, bevelEnabled: false }), stone, 0, 0, -4.9, true); W.receiveShadow = true;
  const niche = add(new THREE.ShapeGeometry(arch(1.7, 1.7), 16), tile, 0, 0, -4.86); niche.material.side = THREE.DoubleSide;
  add(new THREE.ShapeGeometry(arch(1.25, 1.55), 16), M("#125c60"), 0, 0, -4.84);
  add(new THREE.BoxGeometry(14.3, .22, .65), pale, 0, 4.2, -4.68, true);
  for (let x = -6.8; x <= 6.81; x += .68) add(new THREE.BoxGeometry(.3, .3, .3), pale, x, 4.45, -4.68);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(.8, .28 * (i + 1), .42), wood, MINBAR[0], .14 * (i + 1), MINBAR[1] + .84 - i * .42, true);
  for (const x of [-.44, .44]) add(new THREE.BoxGeometry(.05, 1.15, .5), wood, MINBAR[0] + x, .6, MINBAR[1], true);
  add(new THREE.CylinderGeometry(.42, .5, 7.5, 12), stone, -6.4, 3.7, -7); add(new THREE.CylinderGeometry(.7, .55, .3, 12), pale, -6.4, 6.6, -7);
  add(new THREE.ConeGeometry(.5, 1.3, 12), tile, -6.4, 8.1, -7);
  add(new THREE.SphereGeometry(2.6, 32, 16, 0, 7, 0, 1.57), tile, 1.6, 4.1, -8.3);
  const lamps = [];
  for (const x of [-2.1, 1.35]) {
    add(new THREE.CylinderGeometry(.01, .01, 1), M("#3b3026"), x, 3.45, -4.2);
    lamps.push(add(new THREE.SphereGeometry(.13, 14, 10), new THREE.MeshBasicMaterial({ color: "#ffd79a" }), x, 2.9, -4.2));
  }
  return lamps;
}
const SKY = { night: ["#0b1630", "#23365e"], dawn: ["#3a4f86", "#e9a48a"], day: ["#4b93cf", "#cfe4ee"], dusk: ["#3b3f78", "#e58a62"] };
function daylight(t) {
  const row = times[key(t)]; if (!row) return ["day", "day", 0, 1];
  const at = p => Date.parse(`${key(t)}T${row[p]}Z`), M = 60e3;
  const marks = [[at("fajr") - 20 * M, "night", .05], [at("sunrise") - 10 * M, "dawn", .4], [at("sunrise") + 50 * M, "day", 1], [at("maghrib") - 60 * M, "day", 1], [at("maghrib"), "dusk", .45], [at("maghrib") + 50 * M, "night", .05]];
  if (t <= marks[0][0] || t >= marks[5][0]) return ["night", "night", 0, .05];
  const i = marks.findIndex(m => m[0] > t) - 1, f = (t - marks[i][0]) / (marks[i + 1][0] - marks[i][0]);
  return [marks[i][1], marks[i + 1][1], f, marks[i][2] + (marks[i + 1][2] - marks[i][2]) * f];
}

function stage() {
  const canvas = $("scene"), renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .1, 80);
  const skyC = document.createElement("canvas"); skyC.width = 4; skyC.height = 256; const skyT = new THREE.CanvasTexture(skyC); skyT.colorSpace = THREE.SRGBColorSpace; scene.background = skyT;
  const hemi = new THREE.HemisphereLight("#ffffff", "#7a6a60", 1), sun = new THREE.DirectionalLight("#fff", 1), glow = new THREE.PointLight("#ffbf78", 1, 16, 1.2);
  sun.position.set(5, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 }); sun.shadow.bias = -.002;
  glow.position.set(-.3, 3.2, -2.6); scene.add(hemi, sun, glow);
  const lamps = masjid(scene), men = SPOTS.map((_, i) => man(i, scene));
  let angle = .45, lift = .46, zoom = 1, drag = null;
  const fingers = new Map(); let pinch = 0;
  canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e); drag = [e.clientX, e.clientY]; pinch = 0; });
  canvas.addEventListener("pointermove", e => {
    if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, e);
    if (fingers.size === 2) { const [p, q] = [...fingers.values()], gap = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); if (pinch) zoom = Math.min(1.5, Math.max(.45, zoom * pinch / gap)); pinch = gap; return; }
    angle -= (e.clientX - drag[0]) * .006; lift = Math.min(1.2, Math.max(.12, lift + (e.clientY - drag[1]) * .004)); drag = [e.clientX, e.clientY];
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
  let lastSky = "";
  return (t, dt) => {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); }
    const aspect = w / h; camera.aspect = aspect;
    const dist = Math.max(10.2, 9.3 / Math.min(aspect, 1)) * zoom;
    camera.position.set(Math.sin(angle) * Math.cos(lift) * dist, .5 + Math.sin(lift) * dist, .3 + Math.cos(angle) * Math.cos(lift) * dist); camera.lookAt(0, .75, -.35);
    camera.updateProjectionMatrix();
    const [s1, s2, f, light] = daylight(t), skyKey = s1 + s2 + f.toFixed(2);
    if (skyKey !== lastSky) {
      lastSky = skyKey; const g = skyC.getContext("2d"), grad = g.createLinearGradient(0, 0, 0, 256);
      [0, 1].forEach(n => grad.addColorStop(n * .55, "#" + new THREE.Color(SKY[s1][n]).lerp(new THREE.Color(SKY[s2][n]), f).getHexString())); g.fillStyle = grad; g.fillRect(0, 0, 4, 256); skyT.needsUpdate = true;
      hemi.intensity = 1.25 + light * .7; hemi.color.set("#9fb4e6").lerp(new THREE.Color("#ffffff"), light); sun.intensity = .35 + light * 1.7; sun.color.set("#a9bbea").lerp(new THREE.Color("#fff3df"), light); glow.intensity = 13 * (1 - light); lamps.forEach(l => l.material.color.set(light > .8 ? "#e8dcc4" : "#ffd79a"));
    }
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
        if (seg.type.startsWith("khutbah") && !i) { place = MINBAR; facing = Math.PI; pose = seg.type === "khutbah" ? "up" : "sit"; }
      }
      update(pose, place, facing, k);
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
    if (seg.type !== "solo") arabic = stepAt(seg.steps, s.t)[2];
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
  const end = new Date(now()); const months = [];
  for (let y = 2026, m = 12; y < end.getUTCFullYear() || (y === end.getUTCFullYear() && m <= end.getUTCMonth() + 1); m === 12 ? (y++, m = 1) : m++) months.push(`${y}-${String(m).padStart(2, "0")}`);
  try {
    const files = await Promise.all(months.map(async m => { const r = await fetch(LOG + m + ".csv"); if (r.status === 404) return ""; if (!r.ok) throw Error(r.status); return r.text(); }));
    for (const line of files.join("\n").split("\n")) {
      const [date, prayer, due, began, prayed, azan] = line.split(","); if (!/^\d{4}-/.test(date)) continue;
      found[date + prayer] = latest = { date, prayer, due, began, prayed, azan }; if (WITH_AZAN.includes(prayer)) count++;
    }
    log = found; calls = count;
    const place = await fetch(LOG + "quran.json"); if (place.ok) progress = await place.json();
    $("record").textContent = latest ? `Last recorded on GitHub: ${title(latest.prayer)}, due ${latest.due.slice(0, 5)}, began ${latest.began.slice(0, 5)}, ${latest.prayed} prayed` : "Nothing recorded on GitHub yet";
  } catch { $("record").textContent = "The GitHub record could not be loaded"; }
}

function show(view) {
  for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", b.dataset.view === view);
  interrupt();
  if (view === "live") { preview = null; return pump(); }
  const [prayer, form, type] = { adhan: ["dhuhr", "dhuhr", "azan"], sunnah: ["dhuhr", "dhuhr", "solo"], salah: ["dhuhr", "dhuhr", "led"], khutbah: ["dhuhr", "jumuah", "khutbah"], dua: ["dhuhr", "dhuhr", "dua"] }[view];
  preview = { prayer, form, since: now(), caller: calls % 12, offset: timeline(prayer, form).out.find(s => s.type === type).start };
  pump();
}

async function start() {
  const [d, csv] = await Promise.all([fetch("data.json").then(r => r.json()), fetch("times.csv").then(r => r.text()), document.fonts.load("600 20px 'Reem Kufi'"), document.fonts.load("400 20px 'Reem Kufi'")]);
  data = d; ownDua = d.familyDua.flatMap(([about, texts]) => [...texts.map(x => ["dua", say(x), x, about]), ["dua", 2, d.ameen, about]]);
  const [head, ...rows] = csv.trim().split("\n").map(l => l.split(","));
  for (const r of rows) times[r[0]] = Object.fromEntries(head.map((h, i) => [h, r[i]]));
  $("sound").addEventListener("click", () => { listen(listening === null ? chosen : null); words(now()); });
  setInterval(pump, 150); window.speechSynthesis?.getVoices();
  $("views").addEventListener("click", e => e.target.dataset.view && show(e.target.dataset.view));
  fetch("quran.json").then(r => r.json()).then(q => { 
    const places = [], steps = [], sajdahs = new Set(data.sajdahs.map(String));
    q.verses.forEach((verses, surah) => verses.forEach((_, n) => { steps.push(places.length); places.push([surah, n]); if (sajdahs.has(`${surah + 1},${n + 1}`)) for (let i = 0; i < data.sajdahSteps; i++) steps.push(-1); }));
    placeOf = new Map(); places.forEach(p => { const text = q.verses[p[0]][p[1]]; if (!placeOf.has(text)) placeOf.set(text, p); });
    quran = { ...q, places, steps };
   });
  let draw = null;
  try { draw = stage(); } catch (error) { console.error(error); $("nogl").hidden = false; }
  if (query.has("still")) {                            // for checking one moment without the animation
    const v = query.get("view"); if (v) { show(v); preview.offset += +query.get("still"); }
    const t = now(); words(t); for (let i = 0; i < 2; i++) draw(t, 60); window.ready = true; return;
  }
  window.mosque = { audio: () => ({ listening, clip, queue: queue.length, cursor, busy, playing: !player.paused, time: player.currentTime }), reciting, begins: () => Object.fromEntries(Object.keys(data.forms).map(f => [f, Math.ceil(timeline(ORDER.find(p => f.endsWith(p)) || "dhuhr", f).dur)])), dua: total(ownDua), quran: () => quran };
  show("live"); await Promise.race([readLog(), new Promise(r => setTimeout(r, 2500))]); setInterval(readLog, 5 * 60e3);
  let before = performance.now(), spoke = 0;
  const loop = ts => { const dt = Math.min(.1, (ts - before) / 1000); before = ts; const t = now(); if (draw) draw(t, Math.max(dt, 0)); if (ts - spoke > 200) { spoke = ts; words(t); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
start().catch(error => { console.error(error); $("state").textContent = "The page could not load. Please refresh."; });
