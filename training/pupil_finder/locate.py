"""Find the iris in a full upright frame: a dark disc with bright white-of-eye on its left and right."""
import cv2, numpy as np

def _kernels(r):
    n = int(r * 1.7); y, x = np.mgrid[-n:n+1, -n:n+1].astype(np.float32)
    d = np.hypot(x, y); side = np.abs(y) < 0.45 * r
    disc = ((d < 0.92 * r) & (np.abs(y) < 0.6 * r)).astype(np.float32)
    left = ((d > 1.1*r) & (d < 1.5*r) & side & (x < 0)).astype(np.float32)
    right = ((d > 1.1*r) & (d < 1.5*r) & side & (x > 0)).astype(np.float32)
    return disc / disc.sum(), left / left.sum(), right / right.sum()

def locate(bgr, r_frac=(0.07, 0.22), prev=None, work=240):
    """Return (cx, cy, r, score) in pixels of the input frame. prev=(cx,cy,r) limits the search."""
    h, w = bgr.shape[:2]; s = work / w
    small = cv2.resize(bgr, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    g = small[:, :, 1].astype(np.float32)
    white = g - 0.8 * (small[:, :, 2].astype(np.float32) - small[:, :, 0])   # skin is yellow/red, sclera is not
    best = (0, 0, 0, -1e9)
    for r in np.geomspace(r_frac[0]*work, r_frac[1]*work, 14):
        if prev is not None and not 0.8 < r / (prev[2]*s) < 1.25: continue
        kd, kl, kr = _kernels(r)
        d = cv2.filter2D(g, -1, kd, borderType=cv2.BORDER_REPLICATE)
        l = cv2.filter2D(white, -1, kl, borderType=cv2.BORDER_REPLICATE)
        q = cv2.filter2D(white, -1, kr, borderType=cv2.BORDER_REPLICATE)
        m = 0.7*np.minimum(l, q) + 0.3*np.maximum(l, q) - d
        if prev is not None:
            yy, xx = np.mgrid[:m.shape[0], :m.shape[1]]
            m[np.hypot(xx - prev[0]*s, yy - prev[1]*s) > 1.5*r] = -1e9
        i = np.unravel_index(np.argmax(m), m.shape)
        if m[i] > best[3]: best = (i[1]/s, i[0]/s, r/s, float(m[i]))
    return best
