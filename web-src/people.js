// The 12 men: real head, hand and foot meshes, and a kandoora that is one cloth reshaped as they move.
import * as THREE from "three";

// Joints in the side plane: [towards the qibla, height, sideways]. dir and palm say how the hands turn,
// look is how far the head bows, feet how far the feet turn over.
const P = {
  stand: { foot: [0, .1, .11], knee: [.02, .5, .1], hip: [-.01, .93, .08], neck: [-.01, 1.435, 0], head: [.035, 1.575, 0], elbow: [-.01, 1.12, .27], hand: [.185, 1.13, .035], dir: [.12, .1, -1], palm: [-1, 0, 0], look: [.38, 0, 0] },
  ruku: { foot: [0, .1, .12], knee: [-.03, .5, .12], hip: [-.15, .93, .08], neck: [.36, .995, 0], head: [.5, .985, 0], elbow: [.2, .73, .25], hand: [.05, .53, .13], dir: [.3, -1, .05], palm: [-1, -.3, 0], look: [1.3, 0, 0] },
  sujud: { foot: [-.47, .12, .12], knee: [0, .1, .13], hip: [-.13, .55, .09], neck: [.36, .27, 0], head: [.5, .125, 0], elbow: [.33, .2, .3], hand: [.52, .03, .23], dir: [1, 0, -.05], palm: [0, -1, 0], look: [1.75, 0, 0] },
  sit: { foot: [-.36, .06, .1], knee: [.27, .13, .17], hip: [-.2, .27, .08], neck: [-.16, .775, 0], head: [-.115, .915, 0], elbow: [-.12, .47, .25], hand: [.13, .285, .15], dir: [1, -.12, -.12], palm: [0, -1, 0], look: [.3, 0, 0] },
};
P.sujud.feet = [1.8, 0, 0]; P.sit.feet = [Math.PI, 0, 0]; P.stand.feet = P.ruku.feet = [0, 0, 0];
P.dua = { ...P.sit, elbow: [-.02, .52, .23], hand: [.17, .74, .095], dir: [.45, .88, -.08], palm: [-.9, .4, -.2], look: [.12, 0, 0] };
P.read = { ...P.sit, elbow: [-.04, .47, .24], hand: [.2, .53, .12], dir: [.6, .6, -.45], palm: [-.2, .5, -1], look: [.5, 0, 0] };
P.up = { ...P.stand, elbow: [-.02, 1.13, .26], hand: [.05, .83, .25], dir: [.1, -1, -.03], palm: [0, 0, -1], look: [.15, 0, 0] };
P.raise = { ...P.stand, elbow: [.02, 1.15, .31], hand: [.07, 1.5, .19], dir: [0, 1, -.06], palm: [1, 0, 0], look: [.2, 0, 0] };
P.call = { ...P.stand, elbow: [.08, 1.35, .37], hand: [.03, 1.59, .13], dir: [-.25, .9, -.5], palm: [.6, 0, -1], look: [-.12, 0, 0] };
const TURN = { salamR: -1, salamL: 1 };
const KEYS = Object.keys(P.stand);

const SKIN = ["#c4936f", "#c99a76", "#a97652", "#b88460", "#8f5f42", "#cfa27f", "#9d6a49", "#c08d69", "#ad7a56", "#7f5238", "#c79671", "#b58160"];
const HAIR = ["#8b8781", "#1d1510", "#221913", "#15100d", "#120d0b", "#3a271a", "#1a1310", "#57504a", "#241a14", "#0f0c0b", "#2b1d14", "#1b1411"];
const SIZE = [1.02, 1, .97, 1.03, .985, 1.015, .96, 1.0, 1.035, .975, 1.01, .99], WIDE = [1.06, .97, 1.02, .95, 1.05, .98, 1.08, 1.03, .96, 1.0, 1.05, .98];

const mix = (a, b, t) => a + (b - a) * t;
// Half widths of the robe, [place down the body, sideways, front to back]; 0 to 1 is neck to hip, 1 to 2 the thighs
const BODY = [[-.09, .061, .064], [-.02, .064, .067], [.03, .086, .076], [.085, .14, .09], [.15, .182, .102], [.3, .2, .118], [.5, .188, .122], [.75, .176, .122], [.95, .186, .134], [1.1, .196, .14], [1.5, .2, .138], [2, .2, .134]];
function wide(u) { let i = 1; while (i < BODY.length - 1 && u > BODY[i][0]) i++; const a = BODY[i - 1], b = BODY[i], t = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0]))), s = t * t * (3 - 2 * t); return [mix(a[1], b[1], s), mix(a[2], b[2], s)]; }

const R1 = 36, S1 = 30, R2 = 14, S2 = 30, R3 = 18, S3 = 14;
function robeIndex() {
  const index = []; let base = 0;
  for (const [r, s] of [[R1, S1], [R2, S2], [R3, S3], [R3, S3]]) {
    for (let i = 0; i < r - 1; i++) for (let j = 0; j < s; j++) { const a = base + i * s + j, b = base + i * s + (j + 1) % s; index.push(a, a + s, b, b, a + s, b + s); }
    base += r * s;
  }
  return [new Uint16Array(index), base];
}
const [ROBE_INDEX, ROBE_COUNT] = robeIndex();

// A path through three points with its corner rounded; gives [f, y, df, dy] for t from 0 to 2
function bend(a, b, c, t, round) {
  const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), r1 = Math.min(.45, round / l1), r2 = Math.min(.45, round / l2);
  const line = (p, q, s) => [mix(p[0], q[0], s), mix(p[1], q[1], s), q[0] - p[0], q[1] - p[1]];
  if (t <= 1 - r1) return line(a, b, t);
  if (t >= 1 + r2) return line(b, c, t - 1);
  const s = (t - 1 + r1) / (r1 + r2), p = line(a, b, 1 - r1), q = line(b, c, r2), u = 1 - s;
  return [u * u * p[0] + 2 * u * s * b[0] + s * s * q[0], u * u * p[1] + 2 * u * s * b[1] + s * s * q[1], u * (b[0] - p[0]) + s * (q[0] - b[0]), u * (b[1] - p[1]) + s * (q[1] - b[1])];
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function shapeRobe(pos, cur, seed, broad) {
  let o = 0; const put = (x, y, z) => { pos[o++] = x; pos[o++] = Math.max(y, .012); pos[o++] = z; };
  const { neck, hip, knee, foot } = cur;
  const straight = Math.min(1, Math.max(0, ((knee[0] - hip[0]) * (foot[0] - knee[0]) + (knee[1] - hip[1]) * (foot[1] - knee[1])) / (.42 * .4) * .5 + .5));
  const sitting = 1 - straight;
  for (let i = 0; i < R1; i++) {
    // many rings at the shoulders, and the last few close the cloth over the knees
    const last = R1 - 7, end = mix(1.97, 1.96, straight), g = Math.min(1, i / last), closing = Math.max(0, i - last - 1) / 5;
    const t = g < .36 ? -.09 + g / .36 * .29 : .2 + (g - .36) / .64 * (end - .2), shut = Math.sqrt(Math.max(0, 1 - closing * closing));
    const [f, y, df, dy] = bend(neck, hip, knee, t + closing * .26 * sitting, .16), l = Math.hypot(df, dy) || 1, nf = -dy / l, ny = df / l;
    const [wx, wz] = wide(t), rx = wx * shut, rz = wz * shut, loose = Math.min(1, Math.max(0, (t - .25) * 1.2));
    for (let j = 0; j < S1; j++) {
      const q = j / S1 * Math.PI * 2, c = Math.cos(q), s = Math.sin(q);
      const fold = 1 + loose * (.018 * Math.cos(q * 5 + seed) + .012 * Math.cos(q * 9 + seed * 2.3)) + sitting * loose * .035 * Math.sin(t * 17 + s * 2 + seed);
      const x = Math.sign(c) * Math.pow(Math.abs(c), .88) * rx * broad * fold, d = s * rz * fold + (t < .35 && t > 0 ? -.012 * Math.sin(t / .35 * Math.PI) : 0);
      put(x, y + ny * d, -(f + nf * d));
    }
  }
  for (let i = 0; i < R2; i++) {
    const t = i / (R2 - 1), low = t * t, k = mix(mix(.07, -.12, straight), 1.06, t);
    const f = mix(knee[0], foot[0], k), y = mix(knee[1], mix(foot[1] - .045, foot[1], sitting), k), df = foot[0] - knee[0], dy = foot[1] - knee[1], l = Math.hypot(df, dy), nf = -dy / l, ny = df / l;
    const rx = mix(mix(.2, .185, sitting), mix(.215, .2, sitting), t), rz = mix(mix(.134, .1, sitting), mix(.168, .085, sitting), t);
    for (let j = 0; j < S2; j++) {
      const q = j / S2 * Math.PI * 2, c = Math.cos(q), s = Math.sin(q);
      const fold = 1 + .018 * Math.cos(q * 5 + seed) + .012 * Math.cos(q * 9 + seed * 2.3) + low * straight * (.05 * Math.cos(q * 7 + seed) + .035 * Math.cos(q * 12 + seed * 1.7));
      const d = s * rz * fold;
      put(Math.sign(c) * Math.pow(Math.abs(c), .88) * rx * broad * fold, y + ny * d, -(f + nf * d));
    }
  }
  const tf = hip[0] - neck[0], ty = hip[1] - neck[1], tl = Math.hypot(tf, ty);
  for (const side of [-1, 1]) {
    const S = [neck[0] + tf / tl * .085, neck[1] + ty / tl * .1, .118 * broad], E = cur.elbow, H = cur.hand, D = cur.dir, dl = Math.hypot(...D) || 1;
    const W = [H[0] - D[0] / dl * .07, H[1] - D[1] / dl * .07, H[2] - D[2] / dl * .07];
    v3.set(1, 0, 0);
    for (let i = 0; i < R3; i++) {
      const t = Math.max(0, i - 2.6) / (R3 - 3.6), k = i < 3 ? (i - 2.6) * .055 : t * 2, r = .3; let p, dv;                                         // shoulder, elbow, wrist with a rounded elbow
      const L = (a, b, s) => [0, 1, 2].map(n => mix(a[n], b[n], s)), sub = (a, b) => [0, 1, 2].map(n => a[n] - b[n]);
      if (k < 1 - r) { p = L(S, E, k); dv = sub(E, S); } else if (k > 1 + r) { p = L(E, W, k - 1); dv = sub(W, E); }
      else { const s = (k - 1 + r) / (2 * r), a = L(S, E, 1 - r), b = L(E, W, r); p = L(L(a, E, s), L(E, b, s), s); dv = sub(L(E, b, s), L(a, E, s)); }
      v1.set(dv[2] * side, dv[1], -dv[0]).normalize();
      v3.addScaledVector(v1, -v3.dot(v1)).normalize(); v2.crossVectors(v1, v3);
      const rad = (t < .5 ? mix(.088, .073, Math.min(1, t * 2.4)) : mix(.073, .068, (t - .5) * 2)) * Math.sqrt(Math.min(1, i / 2.6 + .02)), wrinkle = 1 + .05 * Math.sin(t * 40 + seed) * Math.exp(-Math.pow((t - .5) * 5, 2));
      for (let j = 0; j < S3; j++) {
        const q = j / S3 * Math.PI * 2, c = Math.cos(q) * rad * wrinkle, s = Math.sin(q) * rad * wrinkle * (1 + .05 * Math.cos(q * 3 + seed));
        put(p[2] * side + v3.x * c + v2.x * s, p[1] + v3.y * c + v2.y * s, -p[0] + v3.z * c + v2.z * s);
      }
    }
  }
}

function nameplate(first, second) {
  const c = document.createElement("canvas"); c.width = 320; c.height = 110;
  const g = c.getContext("2d"); g.textAlign = "center"; g.lineJoin = "round"; g.strokeStyle = "rgba(20,12,6,.75)"; g.fillStyle = "#fff6e2";
  g.font = "400 28px 'Reem Kufi'"; g.lineWidth = 6; g.strokeText(first, 160, 36); g.fillText(first, 160, 36);
  g.font = "600 46px 'Reem Kufi'"; g.lineWidth = 8; g.strokeText(second, 160, 86); g.fillText(second, 160, 86);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, toneMapped: false })); s.scale.set(.8, .275, 1); s.renderOrder = 5;
  return s;
}

function eyeMap() {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); g.fillStyle = "#dfd8ce"; g.fillRect(0, 0, 128, 128);
  for (const [r, colour] of [[19, "#21130b"], [16, "#4a2d19"], [8, "#080505"]]) { g.fillStyle = colour; g.beginPath(); g.arc(64, 64, r, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function pageMap() {
  const c = document.createElement("canvas"); c.width = 128; c.height = 180; const g = c.getContext("2d"); g.fillStyle = "#fbf4df"; g.fillRect(0, 0, 128, 180);
  g.strokeStyle = "#2f7d5c"; g.lineWidth = 5; g.strokeRect(8, 8, 112, 164); g.strokeStyle = "#c69a3f"; g.lineWidth = 2; g.strokeRect(13, 13, 102, 154); g.fillStyle = "#2a241c";
  for (let y = 26; y < 160; y += 11) for (let x = 20; x < 106; x += 5 + (x * 7 + y) % 9) g.fillRect(x, y + (x * 3 + y) % 3, 3 + (x + y) % 6, 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makePeople(scene, shapes, names, spots) {
  const bytes = (text, Kind) => new Kind(Uint8Array.from(atob(text), ch => ch.charCodeAt(0)).buffer);
  const geo = Object.fromEntries(Object.keys(shapes).filter(k => k !== "eyes").map(k => {
    const g = new THREE.BufferGeometry(), p = bytes(shapes[k].p, Int16Array), f = new Float32Array(p.length); for (let i = 0; i < p.length; i++) f[i] = p[i] / 1e4;
    g.setAttribute("position", new THREE.BufferAttribute(f, 3)); g.setIndex(new THREE.BufferAttribute(bytes(shapes[k].i, Uint16Array), 1));
    if (shapes[k].c) { const c = bytes(shapes[k].c, Uint8Array), l = new Float32Array(c.length); for (let i = 0; i < c.length; i++) l[i] = c[i] / 255; g.setAttribute("color", new THREE.BufferAttribute(l, 3)); }
    g.computeVertexNormals(); return [k, g];
  }));
  const cloth = new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: .92, side: THREE.DoubleSide });
  const knit = new THREE.MeshStandardMaterial({ color: "#fbf9f3", roughness: 1 }), eye = new THREE.MeshStandardMaterial({ map: eyeMap(), roughness: .12 });
  const eyeball = new THREE.SphereGeometry(.0142, 20, 14, Math.PI, Math.PI), leaf = new THREE.MeshStandardMaterial({ map: pageMap(), roughness: .9 }), cover = new THREE.MeshStandardMaterial({ color: "#14543a", roughness: .5 });
  const shade = document.createElement("canvas"); shade.width = shade.height = 64; const sg = shade.getContext("2d"), grad = sg.createRadialGradient(32, 32, 4, 32, 32, 32); grad.addColorStop(0, "rgba(20,4,4,.75)"); grad.addColorStop(1, "rgba(20,4,4,0)"); sg.fillStyle = grad; sg.fillRect(0, 0, 64, 64);
  const contact = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shade), transparent: true, depthWrite: false });

  return names.map((name, i) => {
    const g = new THREE.Group(); scene.add(g); g.scale.setScalar(SIZE[i]);
    const mesh = (geometry, material, parent = g, shadow = true) => { const o = new THREE.Mesh(geometry, material); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; };
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[i], roughness: .58 }), face = new THREE.MeshStandardMaterial({ color: SKIN[i], roughness: .58, vertexColors: true }), hair = new THREE.MeshStandardMaterial({ color: HAIR[i], roughness: .95, vertexColors: true });
    const robeGeo = new THREE.BufferGeometry(); robeGeo.setIndex(new THREE.BufferAttribute(ROBE_INDEX, 1));
    const robePos = new THREE.BufferAttribute(new Float32Array(ROBE_COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage); robeGeo.setAttribute("position", robePos);
    const robe = mesh(robeGeo, cloth); robe.frustumCulled = false;
    const head = new THREE.Group(); g.add(head); head.scale.set(.97 + (i * 5 % 7) * .011, 1, .98 + (i * 3 % 5) * .01);
    mesh(geo.head, face, head); const beard = mesh(geo.beard, hair, head, false); beard.scale.set(1, 1 + (i % 4) * .02 - .02, 1 + (i % 3) * .012 - .008); mesh(geo.brows, hair, head, false);
    for (const at of shapes.eyes) { const e = mesh(eyeball, eye, head, false); e.position.set(...at); }
    const cap = mesh(geo.cap, i ? knit : cloth, head);
    if (!i) {                                          // Sheikh Imam wears a ghutra and agal with his kandoora
      cap.scale.set(1.035, 1.03, 1.035);
      const rows = 16, cols = 48, p = [], idx = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const t = r / (rows - 1), q = (c / (cols - 1) - .5) * mix(4.75, 4.1, t), s = t * t * (3 - 2 * t), fold = 1 + t * (.05 * Math.cos(q * 9) + .03 * Math.cos(q * 15 + 1));
        p.push(Math.sin(q) * mix(.0875, .165, s) * fold, mix(.088, -.2, t) - .05 * t * Math.cos(q), Math.cos(q) * mix(.119, .15, s) * fold + .004);
        if (r < rows - 1 && c < cols - 1) { const a = r * cols + c; idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
      }
      const drape = new THREE.BufferGeometry(); drape.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); drape.setIndex(idx); drape.computeVertexNormals(); mesh(drape, cloth, head);
      const cord = new THREE.MeshStandardMaterial({ color: "#0f0f11", roughness: .7 });
      for (const y of [.088, .103]) { const o = mesh(new THREE.TorusGeometry(.1, .0075, 8, 40), cord, head); o.rotation.x = Math.PI / 2 + .1; o.scale.set(.93, 1.24, 1); o.position.set(0, y, .002); }
    }
    const hands = [-1, 1].map(side => { const o = mesh(geo.hand, skin, g, false); o.matrixAutoUpdate = false; return [side, o]; });
    const feet = [-1, 1].map(side => { const o = mesh(geo.foot, skin, g, false); o.scale.x = -side; return [side, o]; });
    const tassel = mesh(new THREE.CylinderGeometry(.0035, .007, .2, 6), new THREE.MeshStandardMaterial({ color: "#d9d2c2", roughness: 1 }), g, false);
    const book = new THREE.Group(); g.add(book);
    for (const side of [-1, 1]) { const half = new THREE.Group(); mesh(new THREE.BoxGeometry(.135, .008, .19), cover, half); const page = mesh(new THREE.BoxGeometry(.125, .012, .178), leaf, half); page.position.y = .009; half.position.x = side * .064; half.rotation.z = side * .16; book.add(half); }
    const spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), contact); spot.rotation.x = -Math.PI / 2; spot.renderOrder = 1; g.add(spot);
    const [first, second] = name.split(" "), plate = nameplate(first, second); scene.add(plate);

    const cur = structuredClone(P.sit), pos = [spots[i][0], spots[i][1], 0]; let yaw = 0, turn = 0, still = 0;
    const update = (pose, place, facing, k, t) => {
      const want = P[pose] || P.sit; let moved = 0;
      for (const j of KEYS) for (let n = 0; n < 3; n++) { const d = (want[j][n] - cur[j][n]) * k; cur[j][n] += d; moved += Math.abs(d); }
      for (let n = 0; n < 3; n++) pos[n] += (place[n] - pos[n]) * k * .6;
      yaw += (facing - yaw) * k * .6; turn += ((TURN[pose] || 0) * 1.15 - turn) * k;
      const breath = Math.sin(t / 1000 * 1.3 + i * 1.7) * .0025;
      if (moved > .0004 || still < 3) { still = moved > .0004 ? 0 : still + 1; shapeRobe(robePos.array, cur, i * 1.37, WIDE[i]); robePos.needsUpdate = true; robeGeo.computeVertexNormals(); }
      head.position.set(0, cur.head[1] + breath, -cur.head[0]); head.rotation.set(-cur.look[0] + breath * 4, turn, 0, "YXZ");
      for (const [side, o] of hands) {
        v2.set(cur.dir[2] * side, cur.dir[1], -cur.dir[0]).normalize(); v3.set(-cur.palm[2] * side, -cur.palm[1], cur.palm[0]);
        v3.addScaledVector(v2, -v3.dot(v2)).normalize(); v1.crossVectors(v2, v3).multiplyScalar(-side);
        const over = pose === "stand" || pose.startsWith?.("stand") ? (side > 0 ? .028 : 0) : 0;
        m4.makeBasis(v1, v2, v3).setPosition(cur.hand[2] * side - v2.x * .08, cur.hand[1] - v2.y * .08 + breath + over * .3, -cur.hand[0] - v2.z * .08 - over); o.matrix.copy(m4); o.matrixWorldNeedsUpdate = true;
      }
      for (const [side, o] of feet) { o.position.set(cur.foot[2] * side * .85, cur.foot[1], -cur.foot[0]); o.rotation.set(-cur.feet[0], -side * .12 * (1 - cur.feet[0] / 3), 0); }
      const tf = cur.hip[0] - cur.neck[0], ty = cur.hip[1] - cur.neck[1], l = Math.hypot(tf, ty), nf = -ty / l, ny = tf / l;
      tassel.position.set(0, cur.neck[1] + ty / l * .13 + ny * .098, -(cur.neck[0] + tf / l * .13 + nf * .098)); tassel.rotation.x = Math.atan2(tf, -ty) * -1 + .06;
      book.visible = pose === "read"; book.position.set(0, cur.hand[1] + .045, -cur.hand[0] - .035); book.rotation.x = .75;
      const low = Math.min(cur.hip[1], 1), long = 1.05 - low * .35; spot.position.set(0, .006, -(cur.knee[0] + cur.hip[0]) / 2 + (low < .7 ? .02 : 0)); spot.scale.set(.85, long + (cur.neck[1] < .5 ? .5 : 0), 1);
      g.position.set(pos[0], pos[2], pos[1]); g.rotation.y = yaw;
      plate.position.set(pos[0], pos[2] + Math.max(cur.head[1], cur.hip[1]) * SIZE[i] + .27, pos[1] - (yaw > 1 ? -1 : 1) * cur.head[0]);
    };
    update.at = () => new THREE.Vector3(pos[0], pos[2] + cur.neck[1], pos[1]);
    update.label = plate;
    return update;
  });
}
