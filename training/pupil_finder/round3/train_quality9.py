"""Second, short training: teach the add-on to guess how wrong each reading will be, now also on dark, blurry, half-closed eyes and on things that are not eyes.
The main model is frozen.   python train_quality9.py EYE.pt OUT.onnx [SHIFT] """
import sys, os, json, cv2, numpy as np, torch, torch.nn.functional as F
H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, os.path.join(H, '..'), os.path.join(H, '../syn7')]
from train import EyeNet, batch; from train_quality import WithQuality; from train_mix9 import worse
from neg import cut
torch.manual_seed(0); st = torch.load(sys.argv[1]); st['out.bias'][1] -= float(sys.argv[3]) if len(sys.argv) > 3 else 0; net = EyeNet(); net.load_state_dict(st); m = WithQuality(net).eval(); fs, es, gs = [], [], []
def add(x, t, tag):
    with torch.no_grad():
        for k in range(0, len(x), 100):
            p, f = m.features(x[k:k+100]); a = (p > .5).float().sum((2, 3)); r = torch.sqrt(a[:, 1] / a[:, 0].clamp(min=40)).clamp(max=1); u = t[k:k+100]; e = (r - u).abs()
            e[u < 0] = (.15 if tag == 'hidden' else .3); fs.append(f); es.append(e); gs.extend([tag] * len(f))
def folder(d, a, b, tag, share):
    X, Y = np.load(f'data/{d}/x.npy', mmap_mode='r'), np.load(f'data/{d}/y.npy', mmap_mode='r')
    for k in range(a, b, 100):
        x, y = batch(X, Y, np.arange(k, min(k+100, b))); s = y.sum((2, 3)); t = torch.where(s[:, 0] > 60, torch.sqrt(s[:, 1] / s[:, 0].clamp(min=1)), torch.tensor(-1.)); add(worse(x, y, share), t, tag)
nq = len(np.load('data/q7/x.npy', mmap_mode='r'))
folder('q7', 0, min(nq, 5000), 'drawn', .5); folder('r5', 33000, 39000, 'real', .6); folder('r6', 34000, 40000, 'real', .6); n = len(np.load('data/neg/x.npy', mmap_mode='r')); folder('neg', n - 9000, n, 'not an eye', .5)
d = np.load('data/qr/d.npz'); x = torch.from_numpy(d['x']).permute(0, 3, 1, 2).float() / 255; t = torch.from_numpy(d['t']).float(); add(x[t < 0], t[t < 0], 'hidden'); add(x[t > 0], t[t > 0], 'real')
rng = np.random.default_rng(0); B = [cut(im, x + rng.normal(0, .08)*r, y + rng.normal(0, .08)*r, r*np.exp(rng.normal(0, .1)))[:, :, ::-1] for f, x, y, r in json.load(open('ak_bad.json')) for im in [cv2.imread(f)] for _ in range(12)]
x = torch.from_numpy(np.stack(B)).permute(0, 3, 1, 2).float() / 255; add(x, torch.full((len(x),), -1.), 'hidden')
f, e, g = torch.cat(fs), torch.cat(es), np.array(gs); y = torch.log(e + .004); mu, sd = f.mean(0), f.std(0) + 1e-4; perm = torch.randperm(len(f)); ho = perm[:3000]; tr = perm[3000:]; print(len(f), {k: int((g == k).sum()) for k in set(gs)})
opt = torch.optim.AdamW(m.q.parameters(), 2e-3, weight_decay=1e-3)
for ep in range(30):
    for i in tr[torch.randperm(len(tr))].split(256): loss = F.smooth_l1_loss(m.q((f[i] - mu) / sd)[:, 0], y[i]); opt.zero_grad(); loss.backward(); opt.step()
with torch.no_grad():
    q = torch.exp(m.q((f[ho] - mu) / sd)[:, 0]); gh = g[ho.numpy()]
    for k in sorted(set(gs)): s = torch.from_numpy(gh == k); print(f'{k}: under .05 {float((q[s] < .05).float().mean()):.0%}, real error of those {float(e[ho][s][q[s] < .05].mean()):.4f}, of the rest {float(e[ho][s][q[s] >= .05].mean()):.4f}')
    m.q[0].bias += -(m.q[0].weight @ (mu / sd)); m.q[0].weight /= sd
torch.onnx.export(m, torch.zeros(1, 3, 128, 128), sys.argv[2], input_names=['image'], output_names=['iris_pupil', 'expected_error'], dynamic_axes={k: {0: 'n'} for k in ('image', 'iris_pupil', 'expected_error')}, opset_version=17, dynamo=False)
