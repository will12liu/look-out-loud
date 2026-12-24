"""Turn a few hundred real eye photos into many different training pictures.
Each time a photo is used it gets a new pupil size (the iris is stretched like rubber), new darkness, colour, reflections, shadow and phone-camera faults.
   python real_eyes.py PHOTO_LIST.json OUT_FOLDER COUNT SEED"""
import sys, os, json, cv2, numpy as np
from multiprocessing import Pool
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../syn9'))
from make_eyes import *
cv2.setNumThreads(1)
IM = {}
def photo(f):
    if f not in IM:
        if len(IM) > 150: IM.clear()
        IM[f] = cv2.imread(f)[:, :, ::-1]
    return IM[f]

def render_real(rng, d, side=None, soft=False):
    im = photo(d['file']); ix, iy, ir = d['iris']; px, py, pr = d['pupil']; r0 = pr / ir
    R = N * rng.uniform(.27, .42); cx, cy = N/2 + rng.normal(0, .045, 2) * N; a = rng.normal(0, .25); fl = rng.choice([-1, 1])
    r1 = np.clip(rng.uniform(.14, .64), r0 * .55, r0 * 2.6) if rng.random() < .8 else r0
    # where the pupil ends up (its offset from the iris centre is kept)
    ox, oy = (px - ix) / ir, (py - iy) / ir; c, s = np.cos(a), np.sin(a)
    side = side or pick_side(rng); XX, YY = side_grid(cx, cy, R, *side) if side[0] < 1 else (X0, Y0)
    u = (XX - cx) / R; v = (YY - cy) / R; u, v = (c*u + s*v) * fl, -s*u + c*v                  # iris units, in the photo's own directions
    t = np.hypot(u, v); w = np.clip((1 - t) / .8, 0, 1); du, dv = u - ox, v - oy; q = np.hypot(du, dv) + 1e-6   # measured from the pupil centre
    # distance from pupil centre to iris edge along this direction, then stretch: 0..r1 -> 0..r0, r1..edge -> r0..edge
    b = (ox*du + oy*dv) / q; e = -b + np.sqrt(np.maximum(b*b + 1 - ox*ox - oy*oy, .01))
    q2 = np.where(q < r1, q * r0 / r1, np.where(q < e, r0 + (q - r1) * (e - r0) / np.maximum(e - r1, .05), q))
    mx = ix + (ox + du / q * q2) * ir; my = iy + (oy + dv / q * q2) * ir
    k = max(1, ir / R); src = im if k < 1.6 else cv2.GaussianBlur(im, (0, 0), .35 * k)
    img = cv2.remap(src, np.float32(mx), np.float32(my), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    out = blur(((mx < 0) | (my < 0) | (mx > im.shape[1]-1) | (my > im.shape[0]-1)).astype(np.float32), 3)[..., None]; img = img * (1 - out) + blur(img, 14) * out
    img = lin(img); di = (t - 1) * R; dp = (q - r1) * R
    iris = edge(di, rng.uniform(4, 14))[..., None]
    if rng.random() < .8:                                                  # darker, less orange iris: like very dark brown eyes in ordinary light
        g = rng.uniform(.12, .8) if d['src'] == 'clinic' else rng.uniform(.4, 1.1); lum = img.mean(2, keepdims=True); sat = rng.uniform(.35, 1.05)
        img = img * (1 - iris) + iris * (lum + (img - lum) * sat).clip(0) * g
    pup = edge(dp, 6)[..., None]
    if rng.random() < .6: img = img * (1 - pup * rng.uniform(.2, .95))        # clinic pupils are a bit grey from the flash
    if rng.random() < .4: img *= rng.uniform(.3, 1)
    if rng.random() < .4: top = cy - R * rng.uniform(.3, 1); img *= (1 - rng.uniform(.1, .7) * np.exp(-np.clip(YY - top, 0, None) / (R * rng.uniform(.1, 1))))[..., None]
    if rng.random() < .75: img += reflections(rng, cx, cy, R, {}, ) * edge(di - .05 * R, .3 * R)[..., None] * rng.uniform(.2, 1)
    img *= rng.uniform(.6, 2.2) * np.exp(rng.normal(0, .12, 3)).astype(np.float32)
    # camera, the same steps as for the drawn eyes
    img = blur(img, abs(rng.normal(0, 2.4)) + .2 if rng.random() < .95 else rng.uniform(4, 9))
    if rng.random() < .3:
        L = rng.integers(3, 17); K = np.zeros((L, L), np.float32); th = rng.uniform(0, np.pi); m = (L-1)/2
        cv2.line(K, (int(m-m*np.cos(th)), int(m-m*np.sin(th))), (int(m+m*np.cos(th)), int(m+m*np.sin(th))), 1.); img = cv2.filter2D(img, -1, K / K.sum())
    img = cv2.resize(np.clip(img, 0, 6), (S, S), interpolation=cv2.INTER_AREA)
    if rng.random() < .5: w = rng.uniform(1.5, 5); img = img * (1 + img / w**2) / (1 + img) * 1.5
    img = np.clip(img, 0, 1) ** (1 / rng.uniform(1.8, 2.7)); b = rng.uniform(0, .12); img = img * (1 - b) + b
    img = img + rng.uniform(0, 1.2) * (img - blur(img, rng.uniform(.8, 2.5)))
    img = img + rng.uniform(0, .025) * rng.standard_normal((S, S, 1)) + rng.uniform(0, .05) * blur(rng.standard_normal((S, S, 3)).astype(np.float32), 1.2)
    img = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    if rng.random() < .45:
        z = int(S / rng.uniform(1.2, 4.2)); tt = cv2.resize(img, (z, z), interpolation=cv2.INTER_AREA)
        img = cv2.resize(cv2.imdecode(cv2.imencode('.jpg', tt, [1, int(rng.integers(20, 80))])[1], 1), (S, S), interpolation=cv2.INTER_CUBIC)
    full = np.stack([di < 0, dp < 0]).astype(np.uint8)[:, 1::2, 1::2]
    A = full.sum((1, 2)); return img, full, dict(iris_r=float((A[0]/np.pi)**.5), pupil_r=float((A[1]/np.pi)**.5), squash=side[0], open=True, src=d['src'], person=str(d['person']))

def chunk(a):
    lst, out, seed, c, n = a; rng = np.random.default_rng([seed, c]); X = np.load(out+'/x.npy', mmap_mode='r+'); Y = np.load(out+'/y.npy', mmap_mode='r+'); inf = []
    G = {k: [d for d in lst if d['src'] == k] for k in {d['src'] for d in lst}}; ks = sorted(G)
    pool = {k: [G[k][j] for j in rng.permutation(len(G[k]))[:40]] for k in ks}
    for i in range(c*250, min(n, c*250+250)):
        P = pool[ks[int(rng.integers(len(ks)))]]; X[i], f, o = render_real(rng, P[int(rng.integers(len(P)))]); Y[i] = np.packbits(f, axis=-1); inf.append(o)
    return inf
if __name__ == '__main__':
    lst = json.load(open(sys.argv[1])); out, n, seed = sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); os.makedirs(out, exist_ok=True)
    np.lib.format.open_memmap(out+'/x.npy', 'w+', np.uint8, (n, S, S, 3)); np.lib.format.open_memmap(out+'/y.npy', 'w+', np.uint8, (n, 2, S, S//8))
    with Pool(4) as p: r = p.map(chunk, [(lst, out, seed, c, n) for c in range((n+249)//250)], chunksize=1)
    json.dump([a for b in r for a in b], open(out+'/info.json', 'w'))
