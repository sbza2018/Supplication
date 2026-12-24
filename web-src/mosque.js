// The Mosque of Ibn Azhar and Naseem: a covered prayer hall with a dome, chandeliers, mihrab, minbar,
// a wall clock and a live prayer time display. Everything is drawn here; no pictures are loaded.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const W = 7.6, BACK = -5.2, FRONT = 13, H = 6.2, DOME = 3.5, DOME_Z = .2;
export const MINBAR = [2.55, -4.35, 1.12];
const GOLD = "#c79a45";

function canvas(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const star = (g, x, y, r, inner, n = 8, turn = 0) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n + turn, q = i % 2 ? inner : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };

// Eight pointed star and cross tiles
function tiles(g, w, h, base, light, line, cell = 128) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let y = 0; y <= h; y += cell) for (let x = 0; x <= w; x += cell) {
    star(g, x + cell / 2, y + cell / 2, cell * .46, cell * .33, 8, Math.PI / 8); g.fillStyle = light; g.fill(); g.lineWidth = cell * .03; g.strokeStyle = line; g.stroke();
    star(g, x + cell / 2, y + cell / 2, cell * .27, cell * .16, 8); g.fillStyle = base; g.fill(); g.stroke();
    g.beginPath(); g.arc(x + cell / 2, y + cell / 2, cell * .07, 0, 7); g.fillStyle = line; g.fill();
    star(g, x, y, cell * .2, cell * .1, 4, 0); g.fillStyle = light; g.fill(); g.stroke();
  }
}
function marble(g, w, h, base, vein, seed = 1) {
  g.fillStyle = base; g.fillRect(0, 0, w, h); let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) { let x = rnd() * w, y = rnd() * h, a = .6 + rnd() * .5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 40; k++) { a += (rnd() - .5) * .5; x += Math.cos(a) * w / 50; y += Math.sin(a) * h / 50; g.lineTo(x, y); } g.strokeStyle = vein; g.globalAlpha = .05 + rnd() * .14; g.lineWidth = .5 + rnd() * 3; g.stroke(); }
  g.globalAlpha = 1;
}
// One prayer place of the carpet: an arch towards the qibla with a border
function carpet(g, w, h) {
  g.fillStyle = "#6a1524"; g.fillRect(0, 0, w, h);
  const arch = (m, top) => { g.beginPath(); g.moveTo(m, h - 26); g.lineTo(m, h * .36); g.bezierCurveTo(m, h * .2, w * .4, h * .17, w / 2, top); g.bezierCurveTo(w * .6, h * .17, w - m, h * .2, w - m, h * .36); g.lineTo(w - m, h - 26); g.closePath(); };
  arch(26, h * .075); g.fillStyle = "#7d1c2d"; g.fill(); g.lineWidth = 7; g.strokeStyle = "#d3a95e"; g.stroke();
  arch(42, h * .115); g.lineWidth = 2.5; g.strokeStyle = "#2f6e68"; g.stroke();
  g.fillStyle = "#d3a95e"; for (const x of [0, w]) { star(g, x, h * .1, 34, 15); g.fill(); star(g, x, h * .1, 13, 6, 6); g.fillStyle = "#6a1524"; g.fill(); g.fillStyle = "#d3a95e"; }
  star(g, w / 2, h * .47, 46, 24); g.fill(); star(g, w / 2, h * .47, 27, 15); g.fillStyle = "#6a1524"; g.fill(); star(g, w / 2, h * .47, 10, 5); g.fillStyle = "#e5c98d"; g.fill();
  g.strokeStyle = "#d3a95e"; g.lineWidth = 2; g.globalAlpha = .55; for (let y = h * .62; y < h - 60; y += 46) for (const x of [w * .3, w * .5, w * .7]) { star(g, x, y + (x === w / 2 ? 22 : 0), 9, 4, 4); g.stroke(); } g.globalAlpha = 1;
  g.fillStyle = "#d3a95e"; g.fillRect(0, h - 15, w, 5); g.fillStyle = "#2f6e68"; g.fillRect(0, h - 9, w, 3); g.fillStyle = "#e9ddc6"; g.fillRect(0, h - 5, w, 5);
  const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - .5) * 16; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0);
}
const archShape = (w, h, point = .62) => { const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, 0); s.lineTo(-r, h); s.bezierCurveTo(-r, h + r * .75, -r * .45, h + r * (.72 + point * .5), 0, h + r * (.9 + point)); s.bezierCurveTo(r * .45, h + r * (.72 + point * .5), r, h + r * .75, r, h); s.lineTo(r, 0); return s; };
const outline = (w, h, x = 0, y = 0) => new THREE.Path(archShape(w, h).getPoints(20).map(p => new THREE.Vector2(p.x + x, p.y + y)));

export function makeMosque(scene, verses) {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: .8, ...o });
  const gold = std({ color: GOLD, metalness: .85, roughness: .32 }), wood = std({ color: "#5a3420", roughness: .55 }), darkWood = std({ color: "#3a2013", roughness: .6 });
  const plaster = std({ color: "#e4d8c3", roughness: .95 }), stone = std({ map: canvas(512, 512, (g, w, h) => marble(g, w, h, "#ddd0bb", "#84735d", 7), [1, 1]), roughness: .35 });
  const add = (geo, mat, x = 0, y = 0, z = 0, cast = false) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.receiveShadow = true; o.castShadow = cast; scene.add(o); return o; };
  const merged = (parts, mat, cast) => add(mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g)), mat, 0, 0, 0, cast);
  const at = (geo, x, y, z, ry = 0) => { geo.rotateY(ry); geo.translate(x, y, z); return geo; };

  // Floor and carpet, one woven place for each man
  add(new THREE.PlaneGeometry(W * 2, FRONT - BACK).rotateX(-Math.PI / 2), std({ map: canvas(512, 512, (g, w, h) => marble(g, w, h, "#d9d0c2", "#7b6f60", 3), [5, 6]), roughness: .25 }), 0, 0, (FRONT + BACK) / 2);
  const rug = canvas(256, 486, carpet, [12, 5]); rug.offset.set(0, 0);
  // rows end 0.62 behind each line of men; the pattern repeats every 1.75
  const near = 3.15 + .62, far = near - 1.75 * 5 + .3;
  rug.repeat.set(12, (near - far) / 1.75);
  add(new THREE.PlaneGeometry(.92 * 12, near - far).rotateX(-Math.PI / 2), std({ map: rug, roughness: 1 }), 0, .005, (near + far) / 2);
  const rug2 = rug.clone(); rug2.repeat.set(12, 4); add(new THREE.PlaneGeometry(.92 * 12, 7).rotateX(-Math.PI / 2), std({ map: rug2, roughness: 1 }), 0, .005, near + 3.5);

  // Qibla wall with the mihrab opening
  const wall = new THREE.Shape(); wall.moveTo(-W, 0); wall.lineTo(-W, H); wall.lineTo(W, H); wall.lineTo(W, 0); wall.holes.push(outline(1.9, 1.75, 0, .001));
  for (const x of [-6.1, 6.1]) wall.holes.push(outline(1.1, 1.9, x, 1));
  const uv = (geo, s) => { const p = geo.attributes.position, u = geo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / s, p.getY(i) / s); return geo; };
  add(uv(new THREE.ShapeGeometry(wall, 20), 3), stone, 0, 0, BACK);
  const tealTile = canvas(512, 512, (g, w, h) => tiles(g, w, h, "#0f4d57", "#1d7f86", "#dcb765"), [1, 1]), dado = tealTile.clone(); dado.repeat.set(1.6, 1.6);
  const dadoMat = std({ map: dado, roughness: .3 });
  for (const [x, w] of [[-(W + 1.35) / 2, W - 1.35], [(W + 1.35) / 2, W - 1.35]]) { const g = new THREE.PlaneGeometry(w, .95); uv(g, 1.2); add(g, dadoMat, x, .475, BACK + .012); }
  // Mihrab: a curved tiled niche with a ribbed half dome
  const niche = new THREE.CylinderGeometry(.95, .95, 1.78, 32, 1, true, Math.PI / 2, Math.PI), nicheMap = canvas(1024, 512, (g, w, h) => tiles(g, w, h, "#123f5c", "#2a8c8e", "#e3bd68"), [1.5, .9]);
  add(niche, std({ map: nicheMap, roughness: .25, side: THREE.BackSide }), 0, .89, BACK).scale.z = .8;
  const ribs = canvas(1024, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "#f4dca0"); l.addColorStop(1, "#1d6f78"); g.fillStyle = l; g.fillRect(0, 0, w, h); for (let i = 0; i <= 16; i++) { g.fillStyle = i % 2 ? "#0f4d5788" : "#e3bd6855"; g.beginPath(); g.moveTo(i * w / 16, 0); g.lineTo(i * w / 16 - 30, h); g.lineTo(i * w / 16 + 30, h); g.fill(); } });
  const shell = add(new THREE.SphereGeometry(.95, 32, 16, Math.PI, Math.PI, 0, Math.PI / 2), std({ map: ribs, roughness: .3, side: THREE.BackSide }), 0, 1.75, BACK); shell.scale.set(1, 1.55, .8);
  const frame = (w, h, extra, x, y, mat, depth = .1) => { const s = archShape(w + extra * 2, h + extra * .2); s.holes.push(outline(w, h, 0, .001)); return add(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 2, curveSegments: 20 }), mat, x, y, BACK + .005, true); };
  frame(1.9, 1.75, .1, 0, 0, gold); frame(2.12, 1.77, .26, 0, 0, std({ map: tealTile, roughness: .3 }), .06); frame(2.66, 1.83, .07, 0, 0, gold, .11);
  merged([-1.5, 1.5].flatMap(x => [at(new THREE.CylinderGeometry(.075, .085, 2, 20), x, 1.1, BACK + .16), at(new THREE.CylinderGeometry(.13, .08, .2, 20), x, 2.2, BACK + .16), at(new THREE.CylinderGeometry(.1, .14, .16, 20), x, .08, BACK + .16)]), gold, true);
  // Quran band under the ceiling, and Allah and Muhammad medallions
  const script = (text, w, h, size, ground, ink) => canvas(w, h, (g) => { g.fillStyle = ground; g.fillRect(0, 0, w, h); g.strokeStyle = GOLD; g.lineWidth = h * .05; g.strokeRect(h * .05, h * .05, w - h * .1, h - h * .1); g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl"; let s = size; do { g.font = `${s}px Amiri`; s -= 2; } while (g.measureText(text).width > w * .93); g.fillText(text, w / 2, h * .53); });
  add(new THREE.PlaneGeometry(11.6, .62), std({ map: script(verses.band, 2048, 110, 78, "#0e3f4a", "#f3d58c"), roughness: .5 }), 0, 4.62, BACK + .03);
  merged([4.27, 4.97].map(y => at(new THREE.BoxGeometry(W * 2, .06, .1), 0, y, BACK + .05)), gold);
  const round = (text) => canvas(256, 256, (g, w) => { g.fillStyle = "#0b3b34"; g.beginPath(); g.arc(w / 2, w / 2, 126, 0, 7); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 12; g.beginPath(); g.arc(w / 2, w / 2, 116, 0, 7); g.stroke(); g.fillStyle = "#f6d88e"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "104px Amiri"; g.fillText(text, w / 2, w * .5); });
  for (const [x, text] of [[1.62, "الله"], [-1.62, "محمد"]]) add(new THREE.CircleGeometry(.36, 40), std({ map: round(text), roughness: .4 }), x, 3.72, BACK + .04);

  // Side walls with stained windows, and the wall behind the camera; all seen from inside only
  const windowMap = canvas(256, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "#eaf6ff"); l.addColorStop(1, "#bfe0ee"); g.fillStyle = l; g.fillRect(0, 0, w, h); const C = ["#2e8fb5", "#e0a63c", "#2f9a78", "#c94f45", "#8fd0e6"]; let k = 0; for (let y = 32; y < h; y += 64) for (let x = 32; x < w; x += 64) { star(g, x, y, 30, 17); g.fillStyle = C[k++ % 5]; g.globalAlpha = .8; g.fill(); g.globalAlpha = 1; star(g, x, y, 12, 7); g.fillStyle = "#fff6d8"; g.fill(); } g.strokeStyle = "#6b5232"; g.lineWidth = 5; for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } });
  const glass = new THREE.MeshBasicMaterial({ map: windowMap, toneMapped: true });
  const pane = (w, h) => { const g = new THREE.ShapeGeometry(archShape(w, h), 20), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / (h + w * .76)); return g; };
  merged([-6.1, 6.1].map(x => at(pane(1.1, 1.9), x, 1, BACK - .12)), glass);
  const sideShape = new THREE.Shape(), long = FRONT - BACK; sideShape.moveTo(0, 0); sideShape.lineTo(0, H); sideShape.lineTo(long, H); sideShape.lineTo(long, 0); const spots = [1.9, 5.2, 8.5, 11.8, 15.1];
  for (const s of spots) sideShape.holes.push(outline(1.5, 2, s, 1.05));
  const sideGeo = uv(new THREE.ShapeGeometry(sideShape, 20), 3), panes = [];
  for (const side of [-1, 1]) {
    const o = add(sideGeo, side < 0 ? stone : new THREE.MeshStandardMaterial({ map: stone.map, roughness: .35, side: THREE.BackSide }), side * W, 0, BACK); o.rotation.y = -Math.PI / 2;
    if (side < 0) o.material = new THREE.MeshStandardMaterial({ map: stone.map, roughness: .35, side: THREE.FrontSide });
    o.material.side = side < 0 ? THREE.BackSide : THREE.FrontSide;
    for (const s of spots) panes.push(at(pane(1.5, 2), side * (W + .1), 1.05, BACK + s, -side * Math.PI / 2));
    const d = new THREE.PlaneGeometry(long, .95); uv(d, 1.2); const w = add(d, dadoMat, side * (W - .012), .475, (FRONT + BACK) / 2); w.rotation.y = -side * Math.PI / 2;
  }
  merged(panes, glass);

  // Columns and arcades along both sides
  const columns = [-3.6, -.2, 3.2, 6.6], shafts = [], trim = [], arcades = [];
  for (const side of [-1, 1]) {
    for (const z of columns) {
      shafts.push(at(new THREE.CylinderGeometry(.2, .23, 2.7, 24), side * 5.55, 1.65, z));
      trim.push(at(new THREE.CylinderGeometry(.36, .21, .34, 8), side * 5.55, 3.15, z), at(new THREE.BoxGeometry(.74, .1, .74), side * 5.55, 3.37, z), at(new THREE.CylinderGeometry(.27, .36, .26, 8), side * 5.55, .16, z), at(new THREE.TorusGeometry(.225, .025, 8, 24).rotateX(Math.PI / 2), side * 5.55, 2.94, z));
    }
    const s = new THREE.Shape(); s.moveTo(-5.3, 0); s.lineTo(-5.3, H - 3.42); s.lineTo(8.3, H - 3.42); s.lineTo(8.3, 0);
    for (const z of columns) s.holes.push(new THREE.Path([...archShape(2.75, .12, .5).getPoints(18)].map(p => new THREE.Vector2(p.x + z + 1.7, p.y + .001))));
    s.holes.push(new THREE.Path([...archShape(2.4, .1, .4).getPoints(18)].map(p => new THREE.Vector2(p.x + 6.95, p.y + .001)))); s.holes.pop();
    arcades.push(at(new THREE.ExtrudeGeometry(s, { depth: .4, bevelEnabled: false, curveSegments: 18 }), 0, 0, 0));
    const g = arcades.at(-1); g.translate(0, 3.42, -.2); g.rotateY(-Math.PI / 2); g.translate(side * 5.55, 0, 0);
  }
  merged(shafts, std({ map: canvas(256, 512, (g, w, h) => marble(g, w, h, "#e6ddcf", "#6d5d4a", 11)), roughness: .18 }), true); merged(trim, gold, true); merged(arcades, plaster);

  // Ceiling with a round opening for the dome; it faces down, so it never blocks a view from above
  const ceilingMap = canvas(512, 512, (g, w, h) => { g.fillStyle = "#e8dcc4"; g.fillRect(0, 0, w, h); g.strokeStyle = "#b98d3f"; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 3; g.strokeRect(34, 34, w - 68, h - 68); star(g, w / 2, h / 2, 190, 120); g.fillStyle = "#175e66"; g.fill(); g.lineWidth = 8; g.stroke(); star(g, w / 2, h / 2, 125, 75, 8, Math.PI / 8); g.fillStyle = "#e8dcc4"; g.fill(); g.stroke(); star(g, w / 2, h / 2, 66, 34); g.fillStyle = "#b98d3f"; g.fill(); for (const x of [70, w - 70]) for (const y of [70, h - 70]) { star(g, x, y, 34, 16); g.fillStyle = "#175e66"; g.fill(); } }, [1, 1]);
  const lid = new THREE.Shape(); lid.moveTo(-W, BACK); lid.lineTo(W, BACK); lid.lineTo(W, FRONT); lid.lineTo(-W, FRONT); const hole = new THREE.Path(); hole.absarc(0, DOME_Z, DOME, 0, Math.PI * 2, true); lid.holes.push(hole);
  const lidGeo = uv(new THREE.ShapeGeometry(lid, 48), 1.9); lidGeo.rotateX(Math.PI / 2); add(lidGeo, std({ map: ceilingMap, roughness: .9, side: THREE.FrontSide }), 0, H, 0);
  // Dome: a drum of windows, then a ribbed painted shell with a Quran ring
  const drumMap = canvas(2048, 128, (g, w, h) => { g.fillStyle = "#0e3f4a"; g.fillRect(0, 0, w, h); g.fillStyle = GOLD; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7); g.fillStyle = "#f3d58c"; g.textAlign = "center"; g.textBaseline = "middle"; g.direction = "rtl"; let s = 74; do { g.font = `${s}px Amiri`; s -= 2; } while (g.measureText(verses.ring).width > w * .47); for (const x of [w / 4, w * 3 / 4]) g.fillText(verses.ring, x, h * .53); });
  drumMap.wrapS = THREE.RepeatWrapping; drumMap.repeat.x = -1;
  add(new THREE.CylinderGeometry(DOME, DOME, .62, 64, 1, true), std({ map: drumMap, side: THREE.BackSide, roughness: .6 }), 0, H + .31, DOME_Z);
  const domeMap = canvas(2048, 1024, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "#f7e3b0"); l.addColorStop(.16, "#d6ad5a"); l.addColorStop(.3, "#1b6d77"); l.addColorStop(1, "#0f4450"); g.fillStyle = l; g.fillRect(0, 0, w, h);
    const n = 24; for (let i = 0; i < n; i++) { const x = (i + .5) * w / n; g.strokeStyle = GOLD; g.lineWidth = 7; g.beginPath(); g.moveTo(i * w / n, 0); g.lineTo(i * w / n, h); g.stroke(); g.fillStyle = "#cfe9ff"; const a = w / n * .28; g.beginPath(); g.moveTo(x - a, h * .96); g.lineTo(x - a, h * .84); g.quadraticCurveTo(x - a, h * .77, x, h * .735); g.quadraticCurveTo(x + a, h * .77, x + a, h * .84); g.lineTo(x + a, h * .96); g.fill(); g.lineWidth = 5; g.stroke(); for (let k = 0; k < 5; k++) { const y = h * (.36 + k * .078), r = 16 + k * 4; star(g, x, y, r, r * .5); g.fillStyle = k % 2 ? "#e9c877" : "#f6ecd2"; g.fill(); } }
    for (const y of [.31, .71, .985]) { g.fillStyle = GOLD; g.fillRect(0, h * y, w, 9); }
  });
  add(new THREE.SphereGeometry(DOME, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), std({ map: domeMap, side: THREE.BackSide, roughness: .55, emissive: "#ffffff", emissiveMap: domeMap, emissiveIntensity: .16 }), 0, H + .62, DOME_Z).scale.y = .92;
  merged([H + .02, H + .62].map(y => { const g = new THREE.TorusGeometry(DOME - .03, .06, 10, 72); g.rotateX(Math.PI / 2); g.translate(0, y, DOME_Z); return g; }), gold);

  // Chandeliers: gold rings of candle lamps with crystal drops
  const lampGlass = new THREE.MeshBasicMaterial({ color: "#fff0cf", toneMapped: false }), crystal = std({ color: "#ffffff", roughness: .05, metalness: .1, transparent: true, opacity: .6, emissive: "#ffdca0", emissiveIntensity: .35 });
  const flare = canvas(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,226,170,.9)"); r.addColorStop(.25, "rgba(255,200,120,.3)"); r.addColorStop(1, "rgba(255,180,90,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const halo = new THREE.SpriteMaterial({ map: flare, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
  const chandelier = (x, y, z, size, tiers, top) => {
    const metal = [at(new THREE.CylinderGeometry(.015, .015, top - y, 6), x, (top + y) / 2, z), at(new THREE.SphereGeometry(.13 * size, 20, 14), x, y - .5 * size, z), at(new THREE.CylinderGeometry(.03 * size, .06 * size, 1.05 * size, 12), x, y - .05 * size, z)], lamps = [], drops = [];
    for (const [r, dy, n] of tiers) {
      const R = r * size, Y = y + dy * size, ring = new THREE.TorusGeometry(R, .028 * size, 8, 56); ring.rotateX(Math.PI / 2); ring.translate(x, Y, z); metal.push(ring);
      for (let i = 0; i < n; i++) {
        const q = i / n * Math.PI * 2, cx = x + Math.cos(q) * R, cz = z + Math.sin(q) * R;
        metal.push(at(new THREE.CylinderGeometry(.045 * size, .02 * size, .06 * size, 8), cx, Y + .045 * size, cz)); lamps.push(at(new THREE.SphereGeometry(.05 * size, 10, 8).scale(1, 1.5, 1), cx, Y + .15 * size, cz));
        for (const o of [0, .5]) { const w = q + o / n * Math.PI * 2; drops.push(at(new THREE.OctahedronGeometry(.032 * size).scale(1, 2.1, 1), x + Math.cos(w) * R, Y - .11 * size - o * .05, z + Math.sin(w) * R)); }
        if (i % 2 === 0) { const arm = new THREE.CylinderGeometry(.01 * size, .01 * size, R, 5); arm.rotateZ(Math.PI / 2); arm.translate(R / 2, 0, 0); arm.rotateY(-q); arm.translate(x, Y, z); metal.push(arm); }
      }
    }
    merged(metal, gold); merged(lamps, lampGlass); merged(drops, crystal);
    const s = new THREE.Sprite(halo); s.position.set(x, y + .05, z); s.scale.setScalar(3.1 * size); scene.add(s);
  };
  chandelier(0, 4.55, DOME_Z, 1.1, [[1.15, -.12, 20], [.78, .2, 14], [.42, .48, 8]], H + .62 + DOME * .9);
  for (const x of [-3.6, 3.6]) chandelier(x, 4.75, -2.6, .62, [[.75, -.1, 12], [.42, .22, 8]], H);
  for (const x of [-3.6, 3.6]) chandelier(x, 4.75, 4.6, .62, [[.75, -.1, 12], [.42, .22, 8]], H);

  // Minbar: carved steps, rails and a canopy with a small dome
  const [mx, mz, my] = MINBAR, steps = [], carved = [], rail = [];
  for (let i = 0; i < 5; i++) steps.push(at(new THREE.BoxGeometry(.95, my / 5 * (i + 1), .3), mx, my / 10 * (i + 1), mz + 1.45 - i * .28));
  steps.push(at(new THREE.BoxGeometry(.95, my, .75), mx, my / 2, mz - .1));
  const lattice = canvas(256, 256, (g, w, h) => { g.fillStyle = "#4b2a18"; g.fillRect(0, 0, w, h); for (let y = 0; y <= h; y += 64) for (let x = 0; x <= w; x += 64) { star(g, x + 32, y + 32, 29, 17); g.strokeStyle = "#b98a48"; g.lineWidth = 3; g.stroke(); star(g, x + 32, y + 32, 13, 7); g.fillStyle = "#8a5a2c"; g.fill(); } }, [2.2, 2.2]);
  for (const x of [-.5, .5]) { const s = new THREE.Shape(); s.moveTo(-.45, 0); s.lineTo(-.45, my + .85); s.lineTo(.3, my + .85); s.lineTo(1.7, .95); s.lineTo(1.7, 0); const g = new THREE.ExtrudeGeometry(s, { depth: .05, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(mx + x + .025, 0, mz); carved.push(g); }
  merged(steps, wood, true); merged(carved, std({ map: lattice, roughness: .5 }), true);
  for (const x of [-.5, .5]) for (const z of [-.42, .27]) rail.push(at(new THREE.CylinderGeometry(.03, .035, 2.05, 10), mx + x, my + 1.02, mz + z)); for (const x of [-.5, .5]) rail.push(at(new THREE.SphereGeometry(.07, 12, 10), mx + x, 1.03, mz + 1.7));
  rail.push(at(new THREE.BoxGeometry(1.2, .1, .92), mx, my + 2.08, mz - .07), at(new THREE.ConeGeometry(.03, .3, 8), mx, my + 3.02, mz - .07)); merged(rail, gold, true);
  const small = add(new THREE.SphereGeometry(.47, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: "#1b6d77", roughness: .35 }), mx, my + 2.13, mz - .07, true); small.scale.y = 1.55;

  // Book stands with Qurans on both sides
  for (const x of [-4.75, 4.75]) { const y = [.35, .85, 1.35]; merged([at(new THREE.BoxGeometry(1.1, 1.65, .05), x, .83, BACK + .08), ...y.map(q => at(new THREE.BoxGeometry(1.1, .04, .32), x, q - .12, BACK + .22)), ...[-.55, .55].map(q => at(new THREE.BoxGeometry(.04, 1.65, .32), x + q, .83, BACK + .22))], darkWood, true); const C = ["#14543a", "#7a1f2b", "#1d3f6e", "#8a6a24"]; C.forEach((c, k) => merged(y.flatMap((q, r) => [0, 1, 2, 3].map(n => at(new THREE.BoxGeometry(.055, .26, .2), x - .46 + ((n * 4 + k + r) % 16) * .061, q + .035, BACK + .22))), std({ color: c, roughness: .5 }))); }

  // The live display beside the mihrab, with the clock above it
  const screen = document.createElement("canvas"); screen.width = 640; screen.height = 800; const screenMap = new THREE.CanvasTexture(screen); screenMap.colorSpace = THREE.SRGBColorSpace; screenMap.anisotropy = 8;
  add(new THREE.BoxGeometry(1.86, 2.3, .1), std({ color: "#15110d", roughness: .35, metalness: .4 }), -2.95, 2.27, BACK + .06, true); merged([[1.96, .05, 0, 1.17], [1.96, .05, 0, -1.17], [.05, 2.38, .97, 0], [.05, 2.38, -.97, 0]].map(([w, h, x, y]) => at(new THREE.BoxGeometry(w, h, .14), -2.95 + x, 2.27 + y, BACK + .07)), gold);
  add(new THREE.PlaneGeometry(1.76, 2.2), new THREE.MeshBasicMaterial({ map: screenMap, toneMapped: false }), -2.95, 2.27, BACK + .115);
  const dial = canvas(512, 512, (g, w) => { const c = w / 2; g.fillStyle = "#fbf6e8"; g.beginPath(); g.arc(c, c, 250, 0, 7); g.fill(); star(g, c, c, 150, 96, 8, Math.PI / 8); g.fillStyle = "#e6f0ea"; g.fill(); g.strokeStyle = "#1b6d77"; g.lineWidth = 4; g.stroke(); g.fillStyle = "#12343a"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "600 58px 'Reem Kufi'"; for (let i = 1; i <= 12; i++) { const q = i * Math.PI / 6; g.fillText(i, c + Math.sin(q) * 192, c - Math.cos(q) * 192); } for (let i = 0; i < 60; i++) { const q = i * Math.PI / 30, r = i % 5 ? 234 : 226; g.lineWidth = i % 5 ? 3 : 8; g.strokeStyle = "#12343a"; g.beginPath(); g.moveTo(c + Math.sin(q) * r, c - Math.cos(q) * r); g.lineTo(c + Math.sin(q) * 244, c - Math.cos(q) * 244); g.stroke(); } });
  const CX = -2.95, CY = 3.84, CR = .345, face = new THREE.Group(); face.position.set(CX, CY, BACK + .05); scene.add(face);
  const part = (geo, mat, z) => { const o = new THREE.Mesh(geo, mat); o.position.z = z; face.add(o); return o; };
  part(new THREE.TorusGeometry(CR, .035, 14, 56), gold, .04); part(new THREE.CircleGeometry(CR, 56), std({ map: dial, roughness: .5 }), .03);
  const hand = (L, w, colour, z) => { const l = L * .72, g = new THREE.PlaneGeometry(w, l); g.translate(0, l * .4, 0); return part(g, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }), z); };
  const hour = hand(.28, .032, "#12343a", .045), minute = hand(.42, .022, "#12343a", .05), second = hand(.46, .009, "#b3261e", .055); part(new THREE.CircleGeometry(.025, 20), gold, .06);

  let shown = -1;
  return {
    glass, halo, lampGlass,
    // info: {t, name, clock, day, hijri, next, left, caller, rows: [[name, time, isNext]], state}
    tick(info) {
      const s = info.t / 1000; second.rotation.z = -(Math.floor(s) % 60) * Math.PI / 30; minute.rotation.z = -(s / 60 % 60) * Math.PI / 30; hour.rotation.z = -(s / 3600 % 12) * Math.PI / 6;
      const now = Math.floor(s); if (now === shown) return; shown = now;
      const g = screen.getContext("2d"), w = 640; g.fillStyle = "#04110f"; g.fillRect(0, 0, w, 800); g.textBaseline = "alphabetic"; g.textAlign = "center";
      const text = (t, x, y, size, colour, weight = 600, align = "center") => { g.textAlign = align; g.fillStyle = colour; g.font = `${weight} ${size}px 'Reem Kufi'`; g.fillText(t, x, y, 600); };
      text(info.name, w / 2, 50, 31, "#f2cd7c"); g.shadowColor = "#ff3b2f"; g.shadowBlur = 18; text(info.clock, w / 2, 172, 128, "#ff5a48"); g.shadowBlur = 0;
      text(info.day, w / 2, 218, 27, "#d9efe6", 400); text(info.hijri, w / 2, 252, 27, "#8ed9c0", 400); g.fillStyle = "#1c5a50"; g.fillRect(30, 270, w - 60, 3);
      info.rows.forEach(([n, t, on], i) => { const y = 316 + i * 47; if (on) { g.fillStyle = "#0f5148"; g.fillRect(30, y - 35, w - 60, 46); } text(n, 54, y, 35, on ? "#fff3c9" : "#e8f3ee", on ? 600 : 400, "left"); text(t, w - 54, y, 37, on ? "#ffd766" : "#7fe3a9", 600, "right"); });
      g.fillStyle = "#1c5a50"; g.fillRect(30, 624, w - 60, 3); text(`Next: ${info.next}`, w / 2, 664, 30, "#d9efe6", 400); g.shadowColor = "#39d98a"; g.shadowBlur = 14; text(info.left, w / 2, 738, 74, "#5df0a5"); g.shadowBlur = 0; text(info.caller, w / 2, 780, 26, "#f2cd7c", 400);
      screenMap.needsUpdate = true;
    },
  };
}
