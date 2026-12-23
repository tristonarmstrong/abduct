#!/usr/bin/env python3
"""Cuts the mascot into the puppet layers that stage.js moves.

  podman run --rm -v "$PWD/web2:/w" localhost/kbd-cad python3 /w/dev/cut.py      (numpy, scipy, Pillow)

Reads  assets/mascot-source.png
Writes assets/cast.webp (colour, one atlas), assets/maps.png (data for the shader), cast.js (where each part is).
All positions in cast.js are pixels of the source picture.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

W = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
DEBUG = os.environ.get("DEBUG_DIR")
src = np.asarray(Image.open(f"{W}/assets/mascot-source.png").convert("RGBA")).astype(np.float64) / 255
rgb, alpha = src[..., :3].copy(), src[..., 3].copy()
H, WID = alpha.shape
Y, X = np.mgrid[0:H, 0:WID].astype(np.float64)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
blur = nd.gaussian_filter


def poly(points, soft=0.0, k=4):
    im = Image.new("L", (WID * k, H * k))
    ImageDraw.Draw(im).polygon([((x + .5) * k, (y + .5) * k) for x, y in points], fill=255)
    m = np.asarray(im.resize((WID, H), Image.BOX)) / 255.0
    return blur(m, soft) if soft else m


def nearest(img, good):
    """Every pixel takes the colour of the nearest good pixel."""
    idx = nd.distance_transform_edt(~good, return_distances=False, return_indices=True)
    return img[idx[0], idx[1]]


def heal(img, good, rounds=(48, 24, 12, 6, 3, 1.5)):
    """Fills the pixels that are not good with a smooth continuation of the good ones."""
    out = nearest(img, good)
    g = good[..., None]
    for s in rounds:
        for _ in range(6):
            out = np.where(g, img, np.stack([blur(out[..., c], s) for c in range(3)], -1))
    return out


# ---- 1. Clean edges. The source has a pale halo: cut 2 px off, then let the inside colours run outwards.

def clean(a, cut=1.9, soft=0.75, smoothness=1.5):
    d = nd.distance_transform_edt(a > 0.5) - nd.distance_transform_edt(a <= 0.5)
    d = blur(d, smoothness)
    return smooth(cut - soft, cut + soft, d)


solid = nd.binary_opening(alpha > 0.93, iterations=1)
# Inside the figure the alpha is 1. Holes are a fault of the source.
fig = nd.binary_fill_holes(alpha > 0.5)
A = clean(fig.astype(float))
core = nd.distance_transform_edt(fig) > 4.5
rgb = np.where((nd.distance_transform_edt(fig) > 3.6)[..., None], rgb, nearest(rgb, core & (alpha > .97)))

R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
green = (G > R + .05) & (G > B + .02)


# ---- 2. The UFO. Its right side is hidden in the source, so the clean left half makes the hull.
# The dome keeps its own right side as far as the laptop, so its light is not a mirror.

U = 2.4                                   # atlas pixels for one source pixel
uw, uh = int(300 * U), int(214 * U)       # canvas; the axis is at x = 150, y = 0 is source y 660
yy, xx = np.mgrid[0:uh, 0:uw] / U
dx, oy = xx - 150 + .5 / U, yy + 660
# Near its outline the source is dark and thin: take the colours from further in.
def inside(px):
    ok = nd.distance_transform_edt(alpha > .5) > px
    return np.where(ok[..., None], src[..., :3], nearest(src[..., :3], ok))


raw, deep = inside(1.5), inside(3.2)


def take(sx, sy, raw=raw):
    c = [np.clip(sy - 640, 0, 249), np.clip(sx - 10, 0, 299)]
    return np.stack([nd.map_coordinates(raw[640:890, 10:310, k], c, order=3, mode="nearest") for k in range(3)], -1).clip(0, 1)


def crisp(points, soft=.55, smoothing=0):
    """A closed outline (dx, y) as a mask on the UFO canvas, with a Catmull-Rom curve through the points."""
    p, out = np.array(points, float), []
    n = len(p)
    for i in range(n):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        for t in np.linspace(0, 1, 14, endpoint=False):
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    k = 4
    im = Image.new("L", (uw * k, uh * k))
    ImageDraw.Draw(im).polygon([((x + 150) * U * k, (y - 660) * U * k) for x, y in out], fill=255)
    return blur(np.asarray(im.resize((uw, uh), Image.BOX)) / 255.0, soft)


mirror = lambda half: half + [(-x, y) for x, y in half[::-1] if x]
# Points on the source picture are (x, y) / 4 + (20, 650) from the 4x crop; the axis there is 600.
P = lambda x, y, s=.065: ((x - 600) / 4, y / 4 + 650 + s * (x - 600) / 4)
half = [P(600, 314), P(530, 317), P(455, 315), P(380, 307), P(326, 297), P(302, 292), P(262, 312), P(180, 358), P(100, 415), P(50, 466), P(41, 480), P(56, 502), P(100, 546), P(200, 598), P(330, 646), P(470, 694), P(600, 710)]
hull_a = crisp(half + [(-x, y) for x, y in half[1:-1][::-1]])
s = .065
ax = -np.abs(dx)
hull = take(170 + ax, oy - s * ax)
# Remove two dirty specks between the windows.
speck = ((ax + 22) / 9) ** 2 + ((oy - 759.5) / 4) ** 2 < 1
hull = heal(hull, ~nd.binary_dilation(speck, iterations=3), (6, 3))
# The light belt is empty in the middle of the source: carry its light across.
lit = hull.max(-1)
t = np.clip((ax + 66) / 66, 0, 1)
far = take(np.full_like(ax, 170 - 66.), oy + (788.6 - 796.9) * smooth(0, 1, t) * 0 - s * -66. - 1.4 * t)
belt = smooth(0, .25, t)[..., None] * (smooth(783.2, 785.2, oy + s * 0) * smooth(797.5, 795.5, oy))[..., None]
hull = hull * (1 - belt) + far * belt
# The mirror would show the light twice: the right side is in shade, with a violet edge light.
side = smooth(-40, 140, dx)[..., None]
hull = hull * (1 - .34 * side) + np.array([.80, .65, .97]) * .20 * side * smooth(60, 135, dx)[..., None] * smooth(795, 760, oy)[..., None]

D = .90
ddx, doy = dx / D, 726 - (726 - oy) / D
dome_l, dome_r = take(183.7 - np.abs(ddx), doy + .02 * np.abs(ddx), deep), take(183.7 + ddx, doy - .045 * ddx, deep)
mix = np.where(ddx < 0, 0, smooth(44, 58, ddx))[..., None]
dome = np.where((ddx < 0)[..., None], take(183.7 + ddx, doy + s * .3 * ddx, deep), dome_r * (1 - mix) + dome_l * mix)
ring = smooth(.86, .95, np.sqrt((dx / (86 * D)) ** 2 + ((oy - 726) / (58 * D)) ** 2))[..., None]
dome = dome * (1 - ring) + np.stack([blur(dome[..., c], 7) for c in range(3)], -1) * ring
rx, ry, base = 86 * D, 58 * D, 726
dome_a = smooth(1.012, .985, np.sqrt((dx / rx) ** 2 + ((oy - base) / ry) ** 2)) * (oy < base + 6)
# Behind the collar the dome only needs a colour.
dome_a = np.maximum(dome_a, ((np.abs(dx) < rx * .97) & (oy >= base) & (oy < base + 8)).astype(float))

legL = [P(346, 630), P(436, 640), P(424, 690), P(334, 824), P(316, 842), P(296, 840), P(287, 822), P(316, 735)]
leg_a = crisp(legL, .5)
legc = take(170 + dx, oy - s * dx)
good = (nd.distance_transform_edt(leg_a > .5) > 1.5) & (oy > 650 + 668 / 4 + .3 * (dx + 62))
legc = heal(legc, good, (3, 1.5))
leg_mir, leg_mira = legc[:, ::-1] * .82, leg_a[:, ::-1]
legs_a = np.maximum(leg_a, leg_mira)
legs = np.where((leg_mira > leg_a)[..., None], leg_mir, legc)
# The third leg stands behind, small and dark.
rear = crisp([(-9, 815), (9, 815), (6.5, 838), (4, 842.5), (0, 844), (-4, 842.5), (-6.5, 838)], .5)
rearc = np.array([.20, .20, .27]) * (1 - .35 * smooth(-7, 7, dx))[..., None]
legs = np.where((rear > legs_a)[..., None], rearc, legs); legs_a = np.maximum(legs_a, rear)


def unsharp(c, amount=.5, r=1.6):
    return (c + amount * (c - np.stack([blur(c[..., i], r) for i in range(3)], -1))).clip(0, 1)


hull, dome = unsharp(hull), unsharp(dome, .3)
top = dome * (1 - hull_a[..., None]) + hull * hull_a[..., None]
ufo_a = 1 - (1 - dome_a) * (1 - hull_a)


# ---- 3. The head. Its outline, the eye openings, the iris, and the skin of a closed eye.

TILT = np.radians(-17.0)                    # the head leans to the left of the picture
ct, st = np.cos(TILT), np.sin(TILT)


def spline(points, closed=False, step=12):
    p, out, n = np.array(points, float), [], len(points)
    for i in range(n if closed else n - 1):
        g = (lambda j: p[j % n]) if closed else (lambda j: p[min(max(j, 0), n - 1)])
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for t in np.linspace(0, 1, step, endpoint=False):
            out.append(tuple(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out + ([] if closed else [tuple(p[-1])])


inside_of = lambda m, px: nd.distance_transform_edt(m) > px
img = src[..., :3]

# Head, neck and antennae are one green shape. This line under the chin cuts the neck off.
chin = spline([(470, 489), (493, 484.2), (512, 485.2), (530, 485.2), (552, 482.2), (576, 475.6), (602, 464.5), (624, 451.5), (640, 440.8), (656, 428)])
around = poly([(260, 330), (260, 40), (740, 40), (740, 428)] + chin[::-1] + [(260, 489)]) > .5
head_all = around & fig
# The outline of the skull goes on under the two antennae.
capL = spline([(396, 252), (403, 244.5), (413, 235), (424, 227), (436, 219.5)])
capR = spline([(545, 181.6), (558, 180.6), (572, 181.6), (586, 184.4), (600, 188)])
antL_zone = poly([(270, 100), (380, 100), (433, 221.5)] + spline([(424, 227), (413, 235), (403, 244.5)]) + [(396, 250), (340, 210), (270, 210)]) > .5
antR_zone = poly([(570, 40), (670, 40), (670, 150), (591, 185.6)] + spline([(586, 184.4), (572, 181.6), (558, 180.6)]) + [(552, 176), (570, 110)]) > .5
skull = head_all & ~antL_zone & ~antR_zone
skull = nd.binary_opening(skull, iterations=2)
near_root = (np.hypot(X - 416, Y - 238) < 34) | (np.hypot(X - 572, Y - 186) < 34)
skull = np.where(near_root, blur(skull.astype(float), 5) > .5, blur(skull.astype(float), 2.5) > .5)

# Eyes: everything in these boxes that is not green, lash included.
eyes_box = {"l": (372, 336, 496, 446), "r": (568, 268, 698, 396)}
IRIS = {"l": (452.6, 388.5, 44.6, 46.2), "r": (614.6, 338.0, 48.0, 50.0)}
SHINE = {"l": (458.4, 362.6, 7.4, 6.4), "r": (622.6, 305.4, 8.4, 7.8)}
SHIFT = {"l": (2.6, 6.2), "r": (-1.0, 7.0)}
head_rgb = heal(img, inside_of(head_all, 2.6), (2, 1))
closed_rgb = head_rgb.copy()
m_open, m_t, m_eye = np.zeros((H, WID)), np.zeros((H, WID)), np.zeros((H, WID))
un, vn = X * ct + Y * st, -X * st + Y * ct          # the frame of the head: v goes from the forehead to the chin
rng = np.random.default_rng(7)
grain = blur(rng.standard_normal((H, WID)), 1.1) * .030 - .05 * smooth(2.4, 3.4, blur(rng.standard_normal((H, WID)), 1.6) * 5.6)
for k, (x0, y0, x1, y1) in eyes_box.items():
    m = np.zeros((H, WID), bool); m[y0:y1, x0:x1] = True
    m &= ~((G > R + .06) & (G > B + .06) & (G > .28))
    l, _ = nd.label(nd.binary_opening(m, iterations=2))
    big = 1 + np.argmax(nd.sum(l > 0, l, range(1, l.max() + 1)))
    eye = nd.binary_fill_holes(l == big)
    eye_s = blur(eye.astype(float), 1.0)
    # The lash is the upper rim. What is left is the opening.
    sx_, sy_ = SHIFT[k]
    low = nd.shift(eye.astype(float), (sy_, sx_), order=1)
    opening = blur(np.minimum(eye.astype(float), low), .9)
    op = opening > .5
    cx, cy, rx_, ry_ = IRIS[k]
    d_iris = np.sqrt(((X - cx) / rx_) ** 2 + ((Y - cy) / ry_) ** 2)
    white = op & (d_iris > 1.09) & (img.min(-1) > .45) & inside_of(op, 2.2)
    sclera = heal(img, white, (20, 10, 5, 2.5))
    lash_c = np.array([.062, .062, .085])
    inner = lash_c * (1 - opening[..., None]) + sclera * opening[..., None]
    e = smooth(.35, .65, eye_s)[..., None]
    skin_ok = inside_of(head_all, 2.6) & ~nd.binary_dilation(eye, iterations=9)
    near = heal(img, skin_ok, (30, 18, 9, 4))
    head_rgb = head_rgb * (1 - e) + inner * e
    # t: 0 at the upper lash, 1 at the lower lid, along v.
    ui = np.round(un).astype(int)
    tops, bots = {}, {}
    for u in np.unique(ui[eye]):
        vs = vn[eye & (ui == u)]
        tops[u], bots[u] = vs.min(), vs.max()
    us = np.array(sorted(tops)); tp = np.array([tops[u] for u in us]); bt = np.array([bots[u] for u in us])
    tp, bt = nd.gaussian_filter1d(tp, 2.2, mode="nearest"), nd.gaussian_filter1d(bt, 2.2, mode="nearest")
    T_, B_ = np.interp(un, us, tp), np.interp(un, us, bt)
    t = (vn - T_) / np.maximum(B_ - T_, 10)
    zone = nd.binary_dilation(eye, iterations=14)
    m_t = np.where(zone, np.clip(t, -.25, 1.25) / 1.5 + 1 / 6, m_t)
    m_open = np.maximum(m_open, opening * (eye_s > .3))
    lid = smooth(.1, .9, blur(nd.binary_dilation(eye, iterations=6).astype(float), 2.6))
    # One channel holds two masks: 0 to .5 is the skin that a lid may cover, .5 to 1 is the eye itself.
    m_eye = np.maximum(m_eye, lid * .5 + .5 * smooth(.3, .9, blur(eye.astype(float), 1.0)) * (lid > .95))
    m_soft = blur(nd.binary_erosion(eye, iterations=3).astype(float), 5) ** .5
    # A closed lid is a ball under skin: a crease on top, light in the middle.
    bulge = 1 + .10 * np.sin(np.pi * np.clip(t * .9, 0, 1)) ** 1.5 - .10 * np.exp(-((t - .03) / .07) ** 2) * m_soft - .05 * np.exp(-((t - 1.05) / .12) ** 2)
    fold = near * bulge[..., None] + grain[..., None] * np.array([1.2, .8, 1.0])
    closed_rgb = closed_rgb * (1 - lid[..., None]) + fold.clip(0, 1) * lid[..., None]
skull_a = clean(skull, 1.0, .75)

# One full iris from the right eye. The lid hides its top and the light sits on it: fill both around the circle.
N = 160; RAD = 74.0
iy, ix = np.mgrid[0:N, 0:N] - (N - 1) / 2
rad, ang = np.sqrt(ix ** 2 + iy ** 2) / RAD, np.arctan2(iy, ix)
cx, cy, rx_, ry_ = IRIS["r"]
PR, PT = np.mgrid[0:120, 0:720]
pr, pt = PR / 119 * 1.02, PT / 720 * 2 * np.pi
px, py = cx + np.cos(pt) * pr * rx_, cy + np.sin(pt) * pr * ry_
polar = np.stack([nd.map_coordinates(img[..., c], [py, px], order=1) for c in range(3)], -1)
hx, hy, hr, hs = SHINE["r"]
ok = (nd.map_coordinates(inside_of(m_open > .5, 6).astype(float), [py, px], order=1) > .5) & (np.hypot((px - hx) / hr, (py - hy) / hs) > 1.45)
pol3, ok3 = np.concatenate([polar] * 3, 1), np.concatenate([ok] * 3, 1)
for r in range(120):
    if not ok3[r].any(): ok3[r] = True
    i = np.arange(2160)
    for c in range(3): pol3[r, :, c] = np.interp(i, i[ok3[r]], pol3[r, ok3[r], c])
fill = np.stack([blur(pol3[..., c], (1.5, 26)) for c in range(3)], -1)
w = blur(ok3.astype(float), 3)[..., None]
polar = (pol3 * w + fill * (1 - w))[:, 720:1440]
iris = np.stack([nd.map_coordinates(np.concatenate([polar[..., c]] * 3, 1), [np.clip(rad / 1.02 * 119, 0, 119), (ang % (2 * np.pi)) / (2 * np.pi) * 720 + 720], order=1) for c in range(3)], -1)
iris *= (1 - .55 * smooth(.93, 1.0, rad))[..., None]
iris_a = smooth(1.0, .972, rad)

# ---- 4. The antennae. Each has a root that lies on the skull, so a bend that starts at 0 shows no seam.


def antenna(zone, root, reach):
    far_ = np.where(zone, 0, np.hypot(X - root[0], Y - root[1]))
    grown = head_all & (zone | (far_ < reach))
    l, _ = nd.label(nd.binary_opening(grown, iterations=2)); grown = l == l[int(root[1]), int(root[0])]
    return clean(head_all, 1.0, .75) * smooth(reach, reach - 7, far_) * blur(grown.astype(float), .6), root


antL_a, rootL = antenna(antL_zone, (416, 238), 20)
antR_a, rootR = antenna(antR_zone, (572, 186), 20)

# ---- 5. The body: neck and hood go on behind the head, the UFO goes away.
ufo_side = poly([(0, 560), (212, 560), (213, 590), (218, 612), (230.6, 640), (234, 650), (258.6, 722.6), (266.6, 747), (258, 763), (251, 775), (247, 797), (250, 815), (258, 829), (267, 838.6), (260, 851), (256.5, 870), (250, 1000), (0, 1000)]) > .5
body = fig & ~around & ~(ufo_side & (Y > 640)) & (X > 200)
l, _ = nd.label(body); body = l == 1 + np.argmax(nd.sum(body, l, range(1, l.max() + 1)))
behind = poly(spline([(486, 497), (490, 487), (499, 475), (520, 462), (560, 448), (610, 443.5), (645, 445), (668, 447)]) + [(668, 470), (640, 500), (560, 520), (500, 510)]) > .5
ok = inside_of(body, 2.6) & ~nd.binary_dilation(around, iterations=3)
body_rgb = heal(img, ok, (4, 2, 1))
body_all = body | (behind & around) | (behind & ~fig & (Y > 470) & (X > 488))
body_all = nd.binary_opening(body_all, iterations=3) | (body_all & (Y > 520))
neck = around & behind
body_rgb = np.where(neck[..., None], body_rgb * .82, body_rgb)
body_a = clean(body_all, 1.0, .75)

hand_box = np.zeros((H, WID), bool); hand_box[690:778, 540:672] = True
hand = nd.binary_opening((G > R + .035) & (G > B + .035) & (G > .16) & hand_box & body, iterations=1)
l, _ = nd.label(hand); hand = nd.binary_fill_holes(l == 1 + np.argmax(nd.sum(hand, l, range(1, l.max() + 1))))
hand_rgb = heal(img, inside_of(hand, 1.0), (2, 1))
hand_a = blur(hand.astype(float), .7)
under = heal(img, body & ~nd.binary_dilation(hand, iterations=6) & ~((G > R + .012) & (G > B - .004) & hand_box), (6, 3, 2))
hole = blur((nd.binary_dilation(hand, iterations=4) & (X < 668)).astype(float), 1.0)[..., None]
body_rgb = body_rgb * (1 - hole) + under * hole

# Maps for the body: R breath, G the K on the hoodie, B the K on the laptop.
laptop = poly([(214, 580), (500, 562), (512, 572), (566, 782), (640, 768), (640, 800), (270, 790)]) > .5
torso = body_all & ~nd.binary_dilation(laptop, iterations=7) & (Y < 742) & (X > 420)
breath = blur(torso.astype(float), 9) * smooth(735, 560, Y) * blur((~nd.binary_dilation(laptop, iterations=3)).astype(float), 5)
sat = img.max(-1) - img.min(-1)
kbox = np.zeros((H, WID)); kbox[580:642, 600:662] = 1
logo_h = blur(smooth(.22, .42, sat) * kbox, .5)
lbox = np.zeros((H, WID)); lbox[652:712, 350:420] = 1
logo_l = blur(smooth(.62, .8, img.min(-1)) * lbox, .5)

# ---- 6. The atlas


def out(rgb_, a_, box=None):
    if box:
        x0, y0, x1, y1 = box
        rgb_, a_ = rgb_[y0:y1, x0:x1], a_[y0:y1, x0:x1]
    return np.dstack([rgb_, a_]).clip(0, 1)


HB, BB = (345, 170, 727, 496), (205, 420, 823, 972)
LB, RB = (284, 118, 446, 266), (546, 44, 656, 212)
DB = (536, 688, 676, 780)
parts = {
    "body": (out(body_rgb, body_a, BB), BB), "ufo": (out(top, ufo_a)[:int(172 * U)], (0, 0, 300, 172)),
    "legs": (out(legs, legs_a)[int(132 * U):int(206 * U)], (0, 132, 300, 206)),
    "head": (out(head_rgb, skull_a, HB), HB), "lids": (out(closed_rgb, skull_a, HB), HB),
    "antL": (out(head_rgb, antL_a, LB), LB), "antR": (out(head_rgb, antR_a, RB), RB),
    "hand": (out(hand_rgb, hand_a, DB), DB), "iris": (np.dstack([iris, iris_a]).clip(0, 1), None),
}
AW, pad = 1360, 6
x = y = pad; shelf = 0; place = {}
for name in ("body", "ufo", "head", "lids", "legs", "antL", "antR", "hand", "iris"):
    h_, w_ = parts[name][0].shape[:2]
    if x + w_ + pad > AW: x, y, shelf = pad, y + shelf + pad, 0
    place[name] = (x, y, w_, h_); x += w_ + pad; shelf = max(shelf, h_)
AH = int(np.ceil((y + shelf + pad) / 16) * 16)
atlas, maps = np.zeros((AH, AW, 4)), np.zeros((AH, AW, 3))
for name, (x, y, w_, h_) in place.items():
    atlas[y:y + h_, x:x + w_] = parts[name][0]


def put_map(name, box, a, b, c):
    x, y, w_, h_ = place[name]
    x0, y0, x1, y1 = box
    maps[y:y + h_, x:x + w_] = np.dstack([a, b, c])[y0:y1, x0:x1]


put_map("head", HB, m_open, m_t, m_eye)
put_map("body", BB, breath, logo_h, logo_l)
# Lights of the UFO, so that the shader can move them: R windows, G belt, B glass.
glow = np.maximum(smooth(.16, .4, top[..., 2] - top[..., 0]), smooth(.6, .72, top[..., 1])) * hull_a * smooth(728, 734, oy)
belt_y = smooth(772, 780, oy + .0009 * dx ** 2)
x, y, w_, h_ = place["ufo"]
maps[y:y + h_, x:x + w_] = np.dstack([glow * (1 - belt_y), glow * belt_y, dome_a * (1 - hull_a)])[:h_, :w_]
im8 = lambda a: Image.fromarray((a.clip(0, 1) * 255 + .5).astype("uint8"))
im8(atlas).save(f"{W}/assets/cast.webp", quality=93, alpha_quality=100, method=6)
im8(maps).save(f"{W}/assets/maps.png", optimize=True)
info = {"w": AW, "h": AH, "parts": {k: {"at": list(place[k]), "box": list(parts[k][1]) if parts[k][1] else None} for k in place},
        "iris": {**IRIS, "size": N, "rad": RAD}, "shine": SHINE, "rootL": rootL, "rootR": rootR}
open(f"{W}/cast.js", "w").write("// Written by dev/cut.py. Do not edit.\nexport const CAST = " + json.dumps(info) + ";\n")
if DEBUG: im8(atlas).save(f"{DEBUG}/atlas.png"); im8(maps).save(f"{DEBUG}/maps.png")
print(AW, AH, {k: os.path.getsize(f"{W}/assets/{k}") for k in ("cast.webp", "maps.png")})
