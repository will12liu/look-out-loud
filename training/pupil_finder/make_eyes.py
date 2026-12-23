"""Synthetic dark-brown eyes with exact pupil and iris masks.

Every picture is drawn from scratch with random numbers. No photo, dataset or 3D asset is used.
The order copies the real world, from the back of the scene to the camera:
  1. white of the eye      2. iris (dark brown, fibres)   3. pupil (almost black)
  4. reflections on the clear front of the eye (they ADD light, so they can hide the pupil edge)
  5. eyelids, shadow, lashes, stray hair    6. camera: blur, phone sharpening, noise, JPEG
Because we chose the circles ourselves, the answer for every picture is known exactly.

render(rng) -> image uint8 RGB (S,S,3), label uint8 (S,S) 0 other / 1 iris / 2 pupil (visible parts),
               info dict with the full circles (cx, cy, iris_r, pupil_r), open flag.
"""
import cv2, numpy as np

S, UP = 128, 2           # output size; draw at 2x then shrink, so edges are smooth
N = S * UP
YY, XX = np.mgrid[:N, :N].astype(np.float32)

def noise(rng, cells, n=N, m=None):
    """Smooth random field, about -1..1, with `cells` bumps across the picture."""
    m = m or n
    a = rng.standard_normal((max(2, int(cells)), max(2, int(cells)))).astype(np.float32)
    return np.clip(cv2.resize(a, (m, n), interpolation=cv2.INTER_CUBIC) * 0.6, -1.5, 1.5)

def edge(d, soft):
    """1 inside (d<0), 0 outside, soft pixels wide ramp."""
    return np.clip(0.5 - d / max(soft, 1e-3), 0, 1)

def blur(a, s):
    return a if s < 0.25 else cv2.GaussianBlur(a, (0, 0), s)

def lin(srgb): return (np.asarray(srgb, np.float32) / 255.0) ** 2.2

def ellipse_dist(cx, cy, r, squash, ang):
    c, s = np.cos(ang), np.sin(ang)
    u = (XX - cx) * c + (YY - cy) * s; v = -(XX - cx) * s + (YY - cy) * c
    return np.hypot(u, v / squash) - r

def iris_layer(rng, cx, cy, R, rp, opt):
    """Dark brown iris with radial fibres, a lighter ring near the pupil and a dark outer rim."""
    base = lin([rng.uniform(34, 98), 0, 0])[0]
    col = np.array([1, rng.uniform(.38, .72), rng.uniform(.18, .55)], np.float32) * base
    d = np.hypot(XX - cx, YY - cy); th = (np.arctan2(YY - cy, XX - cx) + np.pi) / (2*np.pi)
    # fibres: noise that is stretched along the radius
    tex = np.zeros((32, 512), np.float32)
    for f, a in ((60, .5), (140, .35), (24, .4)):
        t = rng.standard_normal((rng.integers(3, 7), f)).astype(np.float32); t[:, -1] = t[:, 0]
        tex += a * cv2.resize(t, (512, 32), interpolation=cv2.INTER_CUBIC)
    rad = np.clip((d - rp) / max(R - rp, 1), 0, 1)
    fib = cv2.remap(tex, th * 511, rad * 31, cv2.INTER_LINEAR)
    k = 1 + rng.uniform(.03, .22) * fib
    k *= 1 + rng.uniform(-.1, .5) * np.exp(-((rad - rng.uniform(.1, .35)) / .15) ** 2)     # collarette
    k *= 1 - rng.uniform(.1, .6) * np.clip((d / R - rng.uniform(.8, .92)) / .1, 0, 1)     # dark rim
    k *= 1 + rng.uniform(0, .5) * ((YY - cy) / R * rng.uniform(-.3, 1) + (XX - cx) / R * rng.uniform(-.6, .6))
    return col * np.clip(k, .15, 4)[..., None]

def poly_mask(rng, x, y, w, h, soft, skew=.25):
    p = np.array([[-w, -h], [w, -h], [w, h], [-w, h]], np.float32) / 2
    p += rng.uniform(-skew, skew, (4, 2)) * min(w, h) * .5
    a = rng.uniform(-.35, .35); c, s = np.cos(a), np.sin(a)
    p = p @ np.array([[c, s], [-s, c]], np.float32) + [x, y]
    m = np.zeros((N, N), np.uint8); cv2.fillPoly(m, [np.int32(p * 16)], 255, cv2.LINE_AA, 4)
    return blur(m.astype(np.float32) / 255, soft)

def light_colour(rng):
    warm = np.array([1, .8, .55]); cool = np.array([.62, .78, 1.])
    t = rng.random(); return (warm * t + cool * (1 - t)).astype(np.float32)

def reflections(rng, cx, cy, R, opt):
    """Light added by the shiny cornea: haze, windows/screens, room clutter and bright lamps."""
    L = np.zeros((N, N, 3), np.float32)
    L += light_colour(rng) * rng.uniform(.002, .035) * np.clip(1 + .6 * noise(rng, 3), .2, 2)[..., None]  # haze
    if not opt.get('reflections', True): return L
    def spot(sx=.6, sy=.8, oy=.15): return cx + rng.normal(0, sx) * R * .7, cy + (oy + rng.normal(0, sy) * .6) * R
    for _ in range(rng.choice([0, 1, 1, 2, 3])):                       # window or screen, faint but large
        x, y = spot(); m = poly_mask(rng, x, y, rng.uniform(.4, 1.5) * R, rng.uniform(.3, 1.2) * R, rng.uniform(.3, 4))
        g = np.clip(1 + rng.uniform(0, .8) * noise(rng, rng.integers(2, 12)), 0, 3)
        L += light_colour(rng) * rng.uniform(.004, .06) * (m * g)[..., None]
    if rng.random() < .65:                                              # room clutter, often in the lower half
        clutter = np.zeros((N, N, 3), np.float32)
        for _ in range(rng.integers(3, 16)):
            x, y = spot(.8, .6, .4); w, h = R * rng.uniform(.04, .6, 2)
            if rng.random() < .3: w, h = rng.uniform(.5, 1.6) * R, rng.uniform(.02, .07) * R
            v = rng.uniform(.01, .25) * (-.5 if rng.random() < .3 else 1)
            clutter += light_colour(rng) * v * poly_mask(rng, x, y, w, h, rng.uniform(.4, 3), .8)[..., None]
        L += np.clip(clutter, 0, None)
    if rng.random() < .3:                                               # window across the lower half, with a dark sill
        x, y = cx + rng.normal(0, .25) * R, cy + rng.uniform(-.1, .5) * R; w, h = rng.uniform(.6, 1.5) * R, rng.uniform(.3, .9) * R
        m = poly_mask(rng, x, y, w, h, rng.uniform(.4, 3), .3)
        L += light_colour(rng) * rng.uniform(.01, .09) * (m * np.clip(1 + .7 * noise(rng, rng.integers(3, 16)), .1, 3))[..., None]
        L *= (1 - rng.uniform(.3, 1) * poly_mask(rng, x, y - h / 2, w, R * rng.uniform(.03, .09), .8))[..., None]
    for _ in range(rng.integers(0, 5) if rng.random() < .7 else rng.integers(5, 14)):   # lamps: small and blown out
        x, y = spot(.7, .7, .1); s = R * rng.uniform(.03, .17)
        m = poly_mask(rng, x, y, s * 2, s * rng.uniform(.8, 2.6), rng.uniform(.4, 1.5), .9)
        L += light_colour(rng) * (rng.uniform(.4, 3) * m + rng.uniform(0, .05) * blur(m, R * .15))[..., None]
    return L

def strands(rng, m, x0, y0, ang, length, width):
    """One curved hair as a polyline drawn on mask m."""
    t = np.linspace(0, 1, 9); bend = rng.normal(0, .5)
    a = ang + bend * t
    px = x0 + np.cumsum(np.cos(a)) * length / 9; py = y0 + np.cumsum(np.sin(a)) * length / 9
    pts = np.int32(np.stack([np.r_[x0, px], np.r_[y0, py]], 1) * 16)
    cv2.polylines(m, [pts], False, int(rng.uniform(110, 255)), max(1, int(round(width))), cv2.LINE_AA, 4)

def render(rng, opt={}):
    # ---- geometry -------------------------------------------------------------------------------
    R = N * rng.uniform(.23, .42)
    cx, cy = N/2 + rng.normal(0, .045) * N, N/2 + rng.normal(0, .045) * N
    ratio = rng.uniform(.12, .72) if rng.random() < .7 else rng.uniform(.13, .32); rp = ratio * R   # extra small pupils: hardest, seen in bright light
    sq, an = rng.uniform(.9, 1), rng.uniform(0, np.pi)
    px, py = cx + rng.normal(0, .03) * R, cy + rng.normal(0, .03) * R
    closed = rng.random() < .06
    di = ellipse_dist(cx, cy, R, sq, an); dp = ellipse_dist(px, py, rp, min(1, sq + rng.uniform(-.02, .04)), an)
    # ---- 1. white of the eye --------------------------------------------------------------------
    sc = lin([rng.uniform(165, 245)] * 3) * np.array([1, rng.uniform(.84, 1), rng.uniform(.75, 1.02)], np.float32)
    img = sc * np.clip(1 + .12 * noise(rng, 4) - rng.uniform(0, .45) * (np.abs(XX - cx) / N), .3, 1.5)[..., None]
    # ---- 2, 3. iris and pupil -------------------------------------------------------------------
    a = edge(di, rng.uniform(1.5, 14))[..., None]; img = img * (1 - a) + iris_layer(rng, cx, cy, R, rp, opt) * a
    a = edge(dp, rng.uniform(1, 5))[..., None]; img = img * (1 - a) + rng.uniform(.0005, .006) * a
    # ---- 5a. lid shadow (before reflections, which are not shaded by it) -------------------------
    tilt = rng.normal(0, .12); cover = rng.choice([rng.uniform(-.25, .3), rng.uniform(.2, .9)], p=[.75, .25])
    top = cy - R * (1 - cover) + tilt * (XX - cx) + ((XX - cx - rng.normal(0, .4) * R) ** 2) / R * rng.uniform(.12, .4)
    bot = cy + R * rng.uniform(.72, 1.35) + tilt * (XX - cx) - ((XX - cx - rng.normal(0, .4) * R) ** 2) / R * rng.uniform(.05, .3)
    if closed: top = bot - rng.uniform(-3, .12 * R)
    img *= (1 - rng.uniform(.1, .75) * np.exp(-np.clip(YY - top, 0, None) / (R * rng.uniform(.08, .45))))[..., None]
    # ---- 4. reflections, only on the wet front of the eye ----------------------------------------
    lens = edge(di - .12 * R, .3 * R)[..., None]
    img += reflections(rng, cx, cy, R, opt) * lens
    # ---- 5b. lids, lashes, hair ------------------------------------------------------------------
    skin = lin([rng.uniform(140, 238), 0, 0])[0] * np.array([1, rng.uniform(.5, .82), rng.uniform(.25, .66)], np.float32)
    lids = np.maximum(edge(YY - top, 2.5), edge(bot - YY, 2.5))
    tex = np.clip(1 + .22 * noise(rng, 5) + .07 * noise(rng, 60) - .35 * np.exp(-np.abs(YY - top) / (R * .12)), .2, 2)
    img = img * (1 - lids[..., None]) + (skin * tex[..., None]) * lids[..., None]
    if opt.get('lids', True):
        m = np.zeros((N, N), np.uint8); col = int(np.clip(cx, 0, N - 1))
        for _ in range(rng.integers(0, 45)):                             # upper lashes, up or hanging down
            x = rng.uniform(0, N); y = float(top[N//2, int(x)])
            down = rng.random() < rng.choice([.15, .6])
            strands(rng, m, x, y, (1 if down else -1) * np.pi/2 + (x - cx) / R * (-.4 if down else .4) + rng.normal(0, .3),
                    R * rng.uniform(.15, .6), rng.uniform(1, 3))
        for _ in range(rng.integers(0, 20)):
            x = rng.uniform(0, N); y = float(bot[N//2, int(x)])
            strands(rng, m, x, y, np.pi/2 + rng.normal(0, .5), R * rng.uniform(.1, .3), rng.uniform(1, 2))
        for _ in range(rng.choice([0, 0, 1, 3])):                         # stray hair across everything
            strands(rng, m, rng.uniform(0, N), -5, np.pi/2 + rng.normal(0, .5), N * rng.uniform(.4, 1.1), rng.uniform(1, 2.5))
        h = blur(m.astype(np.float32) / 255, rng.uniform(.3, 1.5))[..., None] * rng.uniform(.3, .95)
        img = img * (1 - h) + lin([rng.uniform(15, 80)] * 3) * np.array([1, .8, .7], np.float32) * h
    # ---- 6. camera --------------------------------------------------------------------------------
    img *= rng.uniform(.6, 2.2) * np.exp(rng.normal(0, .08, 3)).astype(np.float32)
    if opt.get('camera', True):
        img = blur(img, abs(rng.normal(0, 2.2)) + .3)                    # focus
        if rng.random() < .35:                                           # hand or eye motion
            L = rng.integers(3, 17); k = np.zeros((L, L), np.float32); t = rng.uniform(0, np.pi)
            c = (L - 1) / 2; cv2.line(k, (int(c - c*np.cos(t)), int(c - c*np.sin(t))), (int(c + c*np.cos(t)), int(c + c*np.sin(t))), 1.)
            img = cv2.filter2D(img, -1, k / k.sum())
    img = cv2.resize(np.clip(img, 0, 6), (S, S), interpolation=cv2.INTER_AREA)
    w = rng.uniform(1, 4); img = np.clip(img * (1 + img / w**2) / (1 + img), 0, 1) ** (1 / rng.uniform(1.8, 2.9))
    img = img * (1 - (b := rng.uniform(0, .13))) + b                     # lifted blacks, as in iPhone HDR shown on SDR
    if opt.get('camera', True):
        sh = rng.uniform(0, 1.3); img = img + sh * (img - blur(img, rng.uniform(.8, 2.5)))      # phone sharpening
        lum = rng.standard_normal((S, S, 1)); chroma = blur(rng.standard_normal((S, S, 3)).astype(np.float32), 1.2)
        img = img + (rng.uniform(0, .025) * lum + rng.uniform(0, .05) * chroma)
    img = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    if opt.get('camera', True) and rng.random() < .7:
        ok, e = cv2.imencode('.jpg', img, [1, int(rng.integers(45, 96))]); img = cv2.imdecode(e, 1)
    # ---- the exact answer --------------------------------------------------------------------------
    vis = (lids < .5); lab = np.where((dp < 0) & vis, 2, np.where((di < 0) & vis, 1, 0)).astype(np.uint8)[1::2, 1::2]
    k = np.sqrt(sq)       # radius of the circle with the same area
    seen = float(((dp < 0) & vis).sum() / max(1, (dp < 0).sum()))
    info = dict(cx=cx/UP, cy=cy/UP, iris_r=R*k/UP, pupil_r=rp*k/UP, ratio=ratio, pupil_seen=seen, open=bool(seen > .15))
    if closed or seen <= .15: info['open'] = False
    full = np.stack([di < 0, dp < 0]).astype(np.uint8)[:, 1::2, 1::2]   # whole discs, even under the lid
    return img, lab, full, info

if __name__ == '__main__':
    import sys, time
    rng = np.random.default_rng(int(sys.argv[2]) if len(sys.argv) > 2 else 0); t = time.time(); rows = []
    for _ in range(6):
        row = []
        for _ in range(12):
            im, lab, _, _ = render(rng); row.append(im)
        rows.append(np.hstack(row))
    print('ms per eye', (time.time() - t) / 72 * 1000)
    cv2.imwrite(sys.argv[1], np.vstack(rows)[:, :, ::-1])
