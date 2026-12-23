"""Train on drawn eyes and real eyes together. Every batch holds a fixed share of each folder.
   python train_mix.py OUT.pt MINUTES START.pt FOLDER:SHARE[:FIRST_N] ..."""
import sys, os, copy, time, numpy as np, torch
from train import *
if __name__ == '__main__':
    out, mins, start = sys.argv[1], float(sys.argv[2]), sys.argv[3]; torch.manual_seed(0); rng = np.random.default_rng(int(os.environ.get('SEED', 0))); D = []; LR = float(os.environ.get('LR', 2e-3))
    for a in sys.argv[4:]:
        a = a.split(':'); X, Y = np.load(a[0] + '/x.npy', mmap_mode='r'), np.load(a[0] + '/y.npy', mmap_mode='r'); D.append((X, Y, int(a[1]), min(len(X), int(a[2]) if len(a) > 2 else len(X))))
    net = EyeNet()
    if start != '-': net.load_state_dict(torch.load(start))
    net = net.to(memory_format=torch.channels_last); avg = copy.deepcopy(net); opt = torch.optim.AdamW(net.parameters(), LR, weight_decay=1e-4); t0 = time.time(); step = 0; tot = []; nxt = .1
    while (f := (time.time() - t0) / 60 / mins) < 1:
        for g in opt.param_groups: g['lr'] = LR * min(1, (step + 1) / 200) * (.5 + .5 * np.cos(np.pi * f)) + 1e-5
        net.train(); xy = [batch(X, Y, np.sort(rng.choice(n, k, replace=False))) for X, Y, k, n in D]; x, y = (torch.cat(q) for q in zip(*xy))
        if rng.random() < .5: x, y = x.flip(3), y.flip(3)
        x = (x.clamp(1e-3) ** torch.exp(.2 * torch.randn(len(x), 1, 1, 1)) * torch.exp(.12 * torch.randn(len(x), 3, 1, 1))).clamp(0, 1)
        z = net(x.contiguous(memory_format=torch.channels_last)); p = torch.sigmoid(z)
        dice = 1 - (2 * (p * y).sum((2, 3)) + 20) / (p.sum((2, 3)) + y.sum((2, 3)) + 20)
        loss = F.binary_cross_entropy_with_logits(z, y) + dice.mean(); opt.zero_grad(); loss.backward(); opt.step(); step += 1; tot.append(loss.item())
        with torch.no_grad():
            w = min(.999, step / (step + 20))
            for a, b in zip(avg.state_dict().values(), net.state_dict().values()): a.lerp_(b, 1 - w) if a.is_floating_point() else a.copy_(b)
        if f > nxt: print(f'{f:.0%} step {step} loss {np.mean(tot[-300:]):.4f}', flush=True); torch.save(avg.state_dict(), out.replace('.pt', f'_{round(nxt*10)}.pt')); nxt += .1
    torch.save(avg.state_dict(), out); print('final', step, flush=True)
