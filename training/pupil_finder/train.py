"""Train a small U-Net to colour in the whole pupil disc and the whole iris disc.
   python train.py DATA_FOLDER[,MORE_FOLDERS] VAL_FOLDER OUT.pt MINUTES [start.pt]"""
import sys, time, json, numpy as np, torch, torch.nn as nn, torch.nn.functional as F
torch.set_num_threads(4)

def block(a, b): return nn.Sequential(nn.Conv2d(a, b, 3, padding=1, bias=False), nn.BatchNorm2d(b), nn.ReLU(True),
                                      nn.Conv2d(b, b, 3, padding=1, bias=False), nn.BatchNorm2d(b), nn.ReLU(True))
class EyeNet(nn.Module):
    """Shrink the picture step by step to see the whole eye, then grow it back to mark exact pixels."""
    def __init__(s, w=(12, 24, 40, 64, 80)):
        super().__init__(); s.inp = nn.Conv2d(3, w[0], 5, stride=2, padding=2)
        s.down = nn.ModuleList([block(w[0], w[0])] + [block(a, b) for a, b in zip(w, w[1:])])
        s.up = nn.ModuleList([block(a + b, b) for a, b in zip(w[:0:-1], w[-2::-1])]); s.out = nn.Conv2d(w[0], 2, 1)
    def forward(s, x):
        x = F.relu(s.inp((x - .45) * 4)); keep = []
        for i, d in enumerate(s.down):
            x = d(x if i == 0 else F.max_pool2d(x, 2)); keep.append(x)
        for u, k in zip(s.up, keep[-2::-1]): x = u(torch.cat([F.interpolate(x, scale_factor=2., mode='nearest'), k], 1))
        return F.interpolate(s.out(x), scale_factor=2., mode='bilinear', align_corners=False)

def measure(p):
    """probabilities (B,2,H,W) -> iris radius, pupil radius (pixels), from the painted area"""
    a = (p > .5).float().sum((2, 3)); return torch.sqrt(a / np.pi)

def batch(X, Y, i):
    x = torch.from_numpy(X[i]).permute(0, 3, 1, 2).float() / 255; y = torch.from_numpy(np.unpackbits(Y[i], axis=-1)).float(); return x, y

def evaluate(net, V, info):
    net.eval(); P = []
    with torch.no_grad():
        for k in range(0, len(V[0]), 100): P.append(measure(torch.sigmoid(net(batch(*V, np.arange(k, min(k+100, len(V[0]))))[0]))))
    P = torch.cat(P).numpy(); t = np.array([[q['iris_r'], q['pupil_r'], q['open']] for q in info]); o = t[:, 2] > 0
    r = P[:, 1] / np.maximum(P[:, 0], 1); e = np.abs(r - t[:, 1] / t[:, 0])[o]
    return dict(ratio_mae=float(e.mean()), ratio_median=float(np.median(e)), closed_caught=float((P[~o, 1] < 4).mean()))

if __name__ == '__main__':
    tr, va, out, mins = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]); torch.manual_seed(0); rng = np.random.default_rng(0)
    X, Y = [np.concatenate([np.load(f'{d}/{k}.npy') for d in tr.split(',')]) for k in 'xy']; V = np.load(va + '/x.npy'), np.load(va + '/y.npy'); info = json.load(open(va + '/info.json'))
    net = EyeNet(); print('numbers in the model:', sum(p.numel() for p in net.parameters()), flush=True)
    if len(sys.argv) > 5: net.load_state_dict(torch.load(sys.argv[5]))
    opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-4); t0 = time.time(); step = 0; tot = 0; nxt = 0.1
    while (f := (time.time() - t0) / 60 / mins) < 1:
        for g in opt.param_groups: g['lr'] = 3e-3 * min(1, step / 200) * (0.5 + 0.5 * np.cos(np.pi * f)) + 1e-5
        net.train(); x, y = batch(X, Y, np.sort(rng.choice(len(X), 48, replace=False)))
        if rng.random() < .5: x, y = x.flip(3), y.flip(3)
        z = net(x); p = torch.sigmoid(z)
        dice = 1 - (2 * (p * y).sum((2, 3)) + 20) / (p.sum((2, 3)) + y.sum((2, 3)) + 20)
        loss = F.binary_cross_entropy_with_logits(z, y) + dice.mean()
        opt.zero_grad(); loss.backward(); opt.step(); step += 1; tot += loss.item()
        if f > nxt: print(f'{f:.0%} step {step} loss {tot/step:.3f}', evaluate(net, V, info), flush=True); nxt += .1; torch.save(net.state_dict(), out)
    torch.save(net.state_dict(), out); print('final', step, evaluate(net, V, info), flush=True)
