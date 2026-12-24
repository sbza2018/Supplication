"""Cuts the head, hand and foot for the page out of the MakeHuman base mesh (CC0) into web/people.json.

python3 make_people.py base.obj out.json target...   (targets are MakeHuman .target files, averaged)
"""
import base64
import json
import sys

import numpy as np

obj, out, *targets = sys.argv[1:]
V, faces, group = [], {}, None
for line in open(obj):
    part = line.split()
    if line.startswith("v "):
        V.append([float(x) for x in part[1:4]])
    elif line.startswith("g "):
        group = part[1]
    elif line.startswith("f "):
        faces.setdefault(group, []).append([int(x.split("/")[0]) - 1 for x in part[1:]])
V = np.array(V)
for name in targets:
    file, weight = name.rsplit("=", 1)
    for line in open(file):
        if line[0] not in "#\n":
            i, *d = line.split()
            V[int(i)] += np.array(d, float) * float(weight)
joint = lambda n: V[sorted({v for f in faces["joint-" + n] for v in f})].mean(0)
tris = np.array([t for f in faces["body"] for t in ([f[0], f[1], f[2]], [f[0], f[2], f[3]])[: len(f) - 2]])


def subdivide(v, t):
    """One Loop subdivision step for a triangle mesh with borders, so the face is smooth close up."""
    edges = {}
    for tri in t:
        for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
            edges.setdefault((min(tri[a], tri[b]), max(tri[a], tri[b])), []).append(tri[c])
    index = {e: len(v) + n for n, e in enumerate(edges)}
    mids = np.array([(v[a] + v[b]) / 2 if len(o) != 2 else (v[a] + v[b]) * .375 + (v[o[0]] + v[o[1]]) * .125 for (a, b), o in edges.items()])
    near = [set() for _ in v]
    rim = [set() for _ in v]
    for (a, b), o in edges.items():
        near[a].add(b); near[b].add(a)
        if len(o) != 2:
            rim[a].add(b); rim[b].add(a)
    moved = v.copy()
    for i, n in enumerate(near):
        if len(rim[i]) == 2:
            moved[i] = v[i] * .75 + v[list(rim[i])].sum(0) * .125
        elif n and not rim[i]:
            k = len(n); beta = (0.625 - (0.375 + np.cos(2 * np.pi / k) / 4) ** 2) / k
            moved[i] = v[i] * (1 - k * beta) + v[list(n)].sum(0) * beta
    m = lambda a, b: index[(min(a, b), max(a, b))]
    new = [q for a, b, c in t for q in ((a, m(a, b), m(c, a)), (b, m(b, c), m(a, b)), (c, m(c, a), m(b, c)), (m(a, b), m(b, c), m(c, a)))]
    return np.vstack([moved, mids]), np.array(new)


def cut(keep):
    t = tris[keep[tris].all(1)]
    used = np.unique(t)
    return V[used], np.searchsorted(used, t)


def normals(v, t):
    n = np.zeros_like(v)
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for k in range(3):
        np.add.at(n, t[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


pieces = {}


def pack(name, v, t, extra=None):
    used = np.unique(t); v, t = v[used], np.searchsorted(used, t)
    b = lambda a, k: base64.b64encode(np.asarray(a, k).tobytes()).decode()
    pieces[name] = {"p": b(np.round(v * 1e4), "<i2"), "i": b(t.ravel(), "<u2")}
    if extra is not None:
        pieces[name]["c"] = b(np.clip(extra[used], 0, 1) * 255, "u1")
    print(name, len(v), len(t))


# Head: metres, looking along -z, origin in the middle of the skull
arm = np.abs(V[:, 0]) > 1.05
v, t = cut((V[:, 1] > 5.55) & ~arm)
coarse = v, t
v, t = subdivide(v, t)
centre = np.array([0, 7.72, .42])
place = lambda v: (v - centre) * np.array([-1, 1, -1]) * .1
v, small = place(v), place(coarse[0])
n = normals(v, t)
eyes = [((V[sorted({q for f in faces[f"helper-{s}-eye"] for q in f})]).mean(0) - centre) * np.array([-1, 1, -1]) * .1 for s in "lr"]
import importlib.util, os
paint = importlib.util.spec_from_file_location("paint", os.path.join(os.path.dirname(os.path.abspath(__file__)), "paint_face.py"))
module = importlib.util.module_from_spec(paint); paint.loader.exec_module(module)
module.head(small, coarse[1], normals(small, coarse[1]), eyes, pack, "skin")
module.head(v, t, n, eyes, pack, "hair")
pieces["eyes"] = [list(np.round(e, 5)) for e in eyes]

# Left hand: origin at the wrist, fingers along +y, palm towards -z
wrist, elbow = joint("l-hand"), joint("l-elbow")
tip = joint("l-finger-3-4")
axis = tip - wrist; axis /= np.linalg.norm(axis)
across = joint("l-finger-2-1") - joint("l-finger-5-1"); across -= axis * (across @ axis); across /= np.linalg.norm(across)
palm = np.cross(across, axis)
local = (V - wrist) @ np.array([across, axis, palm]).T
v, t = cut((local[:, 1] > -.32) & (np.linalg.norm(local, axis=1) < 3) & (V[:, 0] > 2.5))
v = (v - wrist) @ np.array([across, axis, palm]).T * .1
pack("hand", v, t)

# Left foot: origin at the ankle, toes along -z
ankle = joint("l-ankle")
v, t = cut((V[:, 1] < -6.9) & (V[:, 0] > 0))
pack("foot", (v - ankle) * np.array([-1, 1, -1]) * .1, t)
json.dump(pieces, open(out, "w"))
