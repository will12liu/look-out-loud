"""Second, short training: teach a tiny add-on to predict how wrong each pupil reading will be.
The main model is frozen. For each new drawn eye we know the true size, so we know the model's real error, and the add-on learns to guess it.
   python train_quality.py EYE.pt DATA_FOLDER OUT.onnx        (drawn eyes the main model has not trained on)
   Also uses real photos: data/qr for training (unusable = nobody could see the pupil edge), data/qt people only for the score."""
import sys, os, json, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
from train import EyeNet, batch

class WithQuality(nn.Module):
    def __init__(s, net):
        super().__init__(); s.n = net; s.q = nn.Sequential(nn.Linear(166, 48), nn.ReLU(), nn.Linear(48, 1))
    def features(s, x):
        n = s.n; h = F.relu(n.inp((x - .45) * 4)); keep = []
        for i, d in enumerate(n.down): h = d(h if i == 0 else F.max_pool2d(h, 2)); keep.append(h)
        deep = keep[-1]
        for u, k in zip(n.up, keep[-2::-1]): h = u(torch.cat([F.interpolate(h, scale_factor=2., mode='nearest'), k], 1))
        p = torch.sigmoid(F.interpolate(n.out(h), scale_factor=2., mode='bilinear', align_corners=False))
        area = p.mean((2, 3)); fuzz = (p * (1 - p)).mean((2, 3)); hard = torch.sigmoid((p - .5) * 40).mean((2, 3))
        return p, torch.cat([deep.mean((2, 3)), deep.amax((2, 3)), area * 5, fuzz * 50, hard * 5], 1)
    def forward(s, x): p, f = s.features(x); return p, torch.exp(s.q(f))[:, 0]

if __name__ == '__main__':
    torch.manual_seed(0); net = EyeNet(); net.load_state_dict(torch.load(sys.argv[1])); m = WithQuality(net).eval()
    X, Y = np.load(sys.argv[2] + '/x.npy', mmap_mode='r'), np.load(sys.argv[2] + '/y.npy'); info = json.load(open(sys.argv[2] + '/info.json')); fs, es = [], []
    with torch.no_grad():
        for k in range(0, len(X), 100):
            p, f = m.features(batch(X, Y, np.arange(k, min(k+100, len(X))))[0]); a = (p > .5).float().sum((2, 3)); r = torch.sqrt(a[:, 1] / a[:, 0].clamp(min=40)).clamp(max=1)
            t = torch.tensor([q['pupil_r'] / q['iris_r'] if q['open'] else -1. for q in info[k:k+100]]); e = (r - t).abs(); e[t < 0] = .3 * (a[t < 0, 1] > 40).float() + .1   # a reading on a closed eye counts as very wrong
            fs.append(f); es.append(e)
    def real(path):
        d = np.load(path); F_, R_ = [], []
        with torch.no_grad():
            for k in range(0, len(d['x']), 100):
                p, h = m.features(torch.from_numpy(d['x'][k:k+100]).permute(0, 3, 1, 2).float() / 255); a = (p > .5).float().sum((2, 3)); F_.append(h); R_.append(torch.sqrt(a[:, 1] / a[:, 0].clamp(min=40)).clamp(max=1))
        r, t = torch.cat(R_), torch.from_numpy(d['t']).float(); e = (r - t).abs(); e[t < 0] = .15; return torch.cat(F_), e, t
    fr, er_, _ = real('data/qr/d.npz'); ft, _, tt = real('data/qt/d.npz')
    f, e = torch.cat(fs), torch.cat(es); n0 = len(f) * 4 // 5; hold = f[n0:], e[n0:]
    f = torch.cat([f[:n0], fr, hold[0]]); e = torch.cat([e[:n0], er_, hold[1]]); y = torch.log(e + .004); n = n0 + len(fr); mu, sd = f[:n].mean(0), f[:n].std(0) + 1e-4
    opt = torch.optim.AdamW(m.q.parameters(), 2e-3, weight_decay=1e-3)
    for ep in range(60):
        for i in torch.randperm(n).split(128): loss = F.smooth_l1_loss(m.q((f[i] - mu) / sd)[:, 0], y[i]); opt.zero_grad(); loss.backward(); opt.step()
    with torch.no_grad():
        g = torch.exp(m.q((f[n:] - mu) / sd)[:, 0]); o = g.argsort(); er = e[n:][o]
        print('real error, from most sure fifth to least sure fifth:', [round(float(c.mean()), 4) for c in er.chunk(5)])
        m.q[0].bias += -(m.q[0].weight @ (mu / sd)); m.q[0].weight /= sd                                       # build the scaling into the layer
        def auc(q): b, g = q[tt < 0], q[tt > 0]; return float((b[:, None] > g[None]).float().mean())
        q = m.forward  # score on test people
        s_ = torch.exp(m.q(ft))[:, 0]; fz = ft[:, -3] / ft[:, -5]
        print('test people: pupil visible vs not visible, sorted correctly', round(auc(s_), 3), '(edge sharpness alone', round(auc(fz), 3), ') median visible', round(float(s_[tt > 0].median()), 4), 'not visible', round(float(s_[tt < 0].median()), 4))
        for c in (.02, .03, .04, .06): print('  cut', c, 'keeps visible', round(float((s_[tt > 0] < c).float().mean()), 2), 'lets through not visible', round(float((s_[tt < 0] < c).float().mean()), 2))
    torch.onnx.export(m, torch.zeros(1, 3, 128, 128), sys.argv[3], input_names=['image'], output_names=['iris_pupil', 'expected_error'], dynamic_axes={k: {0: 'n'} for k in ('image', 'iris_pupil', 'expected_error')}, opset_version=17, dynamo=False)
