"""Train on drawn eyes, real eyes and things that are not eyes. Every batch holds a fixed share of each folder.
Half of the pictures are made worse on the way in: soft focus, shake, half-closed lid, dark and noisy, low resolution, haze.
   python train_mix9.py OUT.pt MINUTES START.pt FOLDER:SHARE[:FIRST_N] ..."""
import sys, os, copy, time, numpy as np, torch
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../syn7'))
from train import *
G = torch.arange(-7, 8).float(); GY, GX = torch.meshgrid(G, G, indexing='ij'); PX = torch.arange(128).float()
def worse(x, y, share=.6):
    """x n,3,128,128 in 0..1. y n,2,128,128 only says where the iris is."""
    n = len(x); U = lambda a, b, *s: torch.rand(n, *s) * (b - a) + a; on = torch.rand(n) < share; hit = lambda p: on & (torch.rand(n) < p)
    r = torch.sqrt(y[:, 0].sum((1, 2)) / np.pi); has = r > 15
    cy = (y[:, 0].sum(2) * PX).sum(1) / y[:, 0].sum((1, 2)).clamp(min=1)
    # half-closed lid: skin colour from just above the eye, a dark lash line at its edge
    k = hit(.25) & has
    if k.any():
        low = cy - r * U(-.1, .85); bend = U(.001, .006); line = (low[:, None] + bend[:, None] * (PX[None] - 64 - U(-20, 20, 1)) ** 2)[:, None, None]
        d = PX.view(1, 1, 128, 1) - line; skin = x[:, :, :6].mean((2, 3), keepdim=True).clamp(.06) * U(.7, 1.2, 1, 1, 1); f = skin * (1 - .35 * torch.exp(d.clamp(max=0) / 14)); lid = torch.sigmoid(-d / U(.6, 2, 1, 1, 1)); lash = torch.exp(-(d / U(1.5, 4, 1, 1, 1)) ** 2) * U(.2, .85, 1, 1, 1)
        z = (x * (1 - lid) + f * lid) * (1 - lash); x = torch.where(k.view(-1, 1, 1, 1), z, x)
    # soft focus or shake: one blur shape per picture
    k = hit(.55); s = U(.5, 3.4, 1, 1); disc = torch.sigmoid((s * 1.7 - torch.hypot(GX, GY)[None]) * 3) * (torch.rand(n, 1, 1) < .5) + torch.exp(-(GX**2 + GY**2)[None] / (2 * s * s)); th = U(0, np.pi, 1, 1); L = U(1, 6.5, 1, 1)
    al = GX * torch.cos(th) + GY * torch.sin(th); ac = -GX * torch.sin(th) + GY * torch.cos(th); shake = torch.sigmoid((L - al.abs()) * 3) * torch.exp(-ac**2 / .8); one = ((GX == 0) & (GY == 0)).float()[None]
    K = torch.where((torch.rand(n) < .35).view(-1, 1, 1), shake, disc); K = torch.where(k.view(-1, 1, 1), K, one.expand_as(K)); K = K / K.sum((1, 2), keepdim=True)
    x = F.conv2d(F.pad(x, (7,) * 4, mode='replicate').reshape(1, 3 * n, 142, 142), K.repeat_interleave(3, 0)[:, None], groups=3 * n).view(n, 3, 128, 128)
    k = hit(.25)[:, None, None, None]; h = U(0, .3, 1, 1, 1); x = torch.where(k, x * (1 - h) + h * U(.5, 1, 3, 1, 1), x)                                            # haze
    k = hit(.45)[:, None, None, None]; g = torch.exp(U(np.log(.25), np.log(.85), 1, 1, 1)); x = torch.where(k, x * g + torch.randn_like(x) * U(0, .02, 1, 1, 1), x)      # dark, noisy
    for i in torch.nonzero(hit(.35))[:, 0].tolist():
        q = int(torch.randint(22, 80, (1,))); x[i] = F.interpolate((F.interpolate(x[i:i+1], (q, q), mode='area') * 40).round() / 40, (128, 128), mode='bilinear', align_corners=False)[0]
    return x.clamp(0, 1)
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
        x = (x.clamp(1e-3) ** torch.exp(.2 * torch.randn(len(x), 1, 1, 1)) * torch.exp(.12 * torch.randn(len(x), 3, 1, 1))).clamp(0, 1); x = worse(x, y)
        z = net(x.contiguous(memory_format=torch.channels_last)); p = torch.sigmoid(z)
        dice = 1 - (2 * (p * y).sum((2, 3)) + 20) / (p.sum((2, 3)) + y.sum((2, 3)) + 20)
        loss = F.binary_cross_entropy_with_logits(z, y) + dice.mean(); opt.zero_grad(); loss.backward(); opt.step(); step += 1; tot.append(loss.item())
        with torch.no_grad():
            w = min(.999, step / (step + 20))
            for a, b in zip(avg.state_dict().values(), net.state_dict().values()): a.lerp_(b, 1 - w) if a.is_floating_point() else a.copy_(b)
        if f > nxt: print(f'{f:.0%} step {step} loss {np.mean(tot[-300:]):.4f}', flush=True); torch.save(avg.state_dict(), out.replace('.pt', f'_{round(nxt*10)}.pt')); nxt += .1
    torch.save(avg.state_dict(), out); print('final', step, flush=True)
