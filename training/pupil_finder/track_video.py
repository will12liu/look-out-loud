"""Run the trained eye model on a folder of upright frames (or a video) and write one CSV line per frame.
   python track_video.py MODEL.onnx INPUT OUT.csv [--fps 20] [--width 1080]"""
import sys, os, csv, glob, argparse, subprocess, numpy as np, cv2, onnxruntime as ort
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from locate import locate
S = 128

class Eye:
    def __init__(s, path):
        o = ort.SessionOptions(); o.intra_op_num_threads = 2; s.net = ort.InferenceSession(path, o, providers=['CPUExecutionProvider'])
    def crop(s, im, cx, cy, half):
        k = S / (2 * half); f = max(1, half / S)                  # shrink with averaging so detail is not aliased
        if f > 1.2: im = cv2.GaussianBlur(im, (0, 0), .5 * f)
        M = np.float32([[k, 0, S/2 - cx*k - .5], [0, k, S/2 - cy*k - .5]])
        return cv2.warpAffine(im, M, (S, S), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    def masks(s, bgr):
        x = bgr[:, :, ::-1].astype(np.float32) / 255; x = np.stack([x, x[:, ::-1]]).transpose(0, 3, 1, 2)
        p = s.net.run(None, {'image': np.ascontiguousarray(x)})[0]; return (p[0] + p[1][:, :, ::-1]) / 2      # average with the mirror image
    def read(s, im, cx, cy, r, zooms=(1.4, 1.65)):
        """Returns dict in input-frame pixels, or None. First pass centres the crop, second pass measures."""
        q = s.masks(s.crop(im, cx, cy, 1.4 * r)); c = s.circle(q[0], cx, cy, 1.4 * r)
        if c is None or not .6 < c[2] / r < 1.5: return None
        cx, cy, r = c; I, P, C = [], [], []
        for z in zooms:
            q = s.masks(s.crop(im, cx, cy, z * r)); i, p = s.circle(q[0], cx, cy, z*r), s.circle(q[1], cx, cy, z*r)
            if i is None or p is None: return None
            I.append(i); P.append(p); C.append(1 - 4 * (q[1] * (1 - q[1])).sum() / max(q[1].sum(), 1))   # sharp mask = sure
        i, p = np.mean(I, 0), np.mean(P, 0); rr = [b[2] / a[2] for a, b in zip(I, P)]
        return dict(cx=i[0], cy=i[1], iris_r=i[2], pupil_cx=p[0], pupil_cy=p[1], pupil_r=p[2], ratio=float(np.mean(rr)),
                    conf=float(np.clip(np.mean(C) - 2 * (max(rr) - min(rr)), 0, 1)))
    def circle(s, m, cx, cy, half):
        b = m > .5; n = b.sum()
        if n < 40: return None
        y, x = np.nonzero(b); k = 2 * half / S; return cx + (x.mean() + .5 - S/2) * k, cy + (y.mean() + .5 - S/2) * k, np.sqrt(n / np.pi) * k

def frames(src, fps, width):
    if os.path.isdir(src):
        for f in sorted(glob.glob(src + '/*.jpg')): yield cv2.imread(f)
    else:
        a = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', src, '-vf', f'fps={fps},scale={width}:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', '-'], stdout=subprocess.PIPE)
        buf = b''
        while d := a.stdout.read(1 << 20):
            buf += d
            while (e := buf.find(b'\xff\xd9')) > 0: yield cv2.imdecode(np.frombuffer(buf[:e+2], np.uint8), 1); buf = buf[e+2:]

if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('model'); a.add_argument('input'); a.add_argument('out'); a.add_argument('--fps', type=float, default=20); a.add_argument('--width', type=int, default=1080)
    a = a.parse_args(); eye = Eye(a.model); prev = None; miss = 0
    with open(a.out, 'w', newline='') as f:
        w = csv.writer(f); w.writerow('frame t_sec cx cy iris_r pupil_r ratio conf pupil_cx pupil_cy'.split())
        for n, im in enumerate(frames(a.input, a.fps, a.width)):
            x, y, r, sc = locate(im, prev=prev); d = eye.read(im, x, y, r) if sc > 30 else None
            if d is None and prev is not None:
                x, y, r, sc = locate(im); d = eye.read(im, x, y, r) if sc > 30 else None
            prev = (d['cx'], d['cy'], d['iris_r']) if d else (prev if (miss := miss + 1) < 10 else None)
            if d: miss = 0
            w.writerow([n, round(n/a.fps, 3)] + ([round(d[k], 4) for k in 'cx cy iris_r pupil_r ratio conf pupil_cx pupil_cy'.split()] if d else [''] * 4 + ['', 0, '', '']))
