"""Skin colours, beard, eyebrows and prayer cap for the MakeHuman head. Metres, looking along -z."""
import numpy as np


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def head(v, t, n, eyes, pack, part):
    x, y, z = v.T
    side, front = np.abs(x), -z
    rng = np.random.default_rng(4)
    noise = rng.random(len(v))
    # colours are multiplied by each man's own skin tone
    c = np.ones((len(v), 3))
    def tint(mask, colour):
        c[:] = c * (1 - mask[:, None]) + c * np.array(colour) * mask[:, None]
    mouth = (smooth(.030, .024, side) * smooth(-.0275, -.0315, y) * smooth(-.0505, -.0465, y)) * smooth(.085, .095, front)
    tint(mouth, (.80, .52, .50))
    tint(smooth(.05, .02, np.hypot(side - .045, (y + .005) * 1.1)) * smooth(.06, .09, front) * .5, (1.03, .84, .80))
    tint(smooth(.02, .006, np.hypot(side, y - .0)) * smooth(.11, .125, front) * .5, (1.02, .84, .8))
    for ex, ey, _ in eyes:
        tint(smooth(.028, .014, np.hypot((x - ex) * .8, y - ey)) * smooth(.06, .08, front) * .55, (.72, .60, .58))
    tint(smooth(.088, .10, side) * .35, (1.02, .80, .76))
    c *= (1 + (noise - .5) * .05)[:, None]
    # crown under the cap and short hair at the back and sides
    ear = smooth(.034, .022, np.hypot(z - .018, (y - .014) * .85)) * smooth(.072, .082, side)
    hairline = np.where(front > .02, .5, 0)
    hair = smooth(-.055, -.030, y) * smooth(.012, -.004, front - .012) * (1 - ear) * smooth(.5, 0, hairline)
    temple = smooth(.0, .02, y - .02) * smooth(.045, .03, front) * smooth(.06, .07, side) * (1 - ear)
    hair = np.maximum(hair, temple)

    # beard: painted softly on the skin, with a shell over the jaw that is thick at the chin
    jaw = np.interp(front, [-.01, .02, .05, .08, .10], [.030, .012, -.018, -.024, -.024])
    below = smooth(jaw + .004, jaw - .010, y)
    bottom = np.interp(front, [-.01, .03, .07, .10], [-.022, -.062, -.088, -.100])
    under = smooth(bottom - .010, bottom + .006, y)
    reach = smooth(-.012, .004, front)
    lips = smooth(.0, 1, np.clip(1.15 - np.hypot(side / .031, (y + .039) / .0145), 0, 1)) * smooth(.08, .09, front)
    moustache = smooth(.040, .030, side) * smooth(-.0165, -.0205, y) * smooth(-.034, -.031, y) * smooth(.09, .098, front)
    mask = np.maximum(below * under * reach, moustache) * (1 - np.clip(lips * 2.2 - moustache, 0, 1)) * (1 - ear)
    if part == "skin":
        dark = np.maximum(hair * .97, smooth(.05, .55, mask) * .93)
        tint(dark, (.16, .13, .12))
        keep = (y > -.150) & ((y > -.085) | (np.hypot(x, z - .018 - (-.085 - y) * .12) < .073))
        pack("head", v, t[keep[t].all(1)], c)
        return
    chin = smooth(.05, .0, side) * smooth(-.045, -.075, y) * smooth(.03, .07, front)
    away = n * (mask * (.0035 + noise * .0022) + mask * chin * .009)[:, None] + np.array([0, -1, 0]) * (mask * chin * .014)[:, None]
    shade = np.repeat((.75 + .5 * noise)[:, None], 3, 1)
    small = np.flatnonzero((mask[t] > .45).all(1))
    pack("beard", v + away, t[small], shade)
    # eyebrows and hair share the beard's colour
    brow = np.zeros(len(v))
    for ex, ey, _ in eyes:
        u = (side - .014) / .040
        line = ey + .0215 + .006 * np.sin(np.clip(u, 0, 1) * 2.2) - .004 * u
        brow = np.maximum(brow, smooth(.0062, .0030, np.abs(y - line)) * smooth(-.08, .06, u) * smooth(1.12, .9, u) * smooth(.05, .07, front))
    pack("brows", v + n * (.0008 + .0014 * noise * brow)[:, None], t[(brow[t] > .35).all(1)], shade)

    # cap: the skull above a slightly tilted line, pushed out and flattened on top
    line = .062 + .10 * front
    crown = np.clip((y - line) / .06, 0, 1)
    cap = v + n * (.0065 + .001 * crown)[:, None]
    cap[:, 1] = np.where(cap[:, 1] > line, line + (cap[:, 1] - line) * .96 + .012 * crown, cap[:, 1])
    pack("cap", cap, t[((y - line)[t] > -.004).all(1)])
