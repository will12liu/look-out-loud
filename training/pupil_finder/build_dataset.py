"""Draw many synthetic eyes in parallel and store them as .npy files.
   python build_dataset.py OUT_FOLDER COUNT SEED [switches to turn off: reflections lids camera]"""
import sys, os, json, numpy as np, cv2
from multiprocessing import Pool
from make_eyes import render, S
cv2.setNumThreads(1)
out, n, seed = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); opt = {k: False for k in sys.argv[4:]}
CH = 250

def chunk(c):
    rng = np.random.default_rng([seed, c]); X = np.load(f'{out}/x.npy', mmap_mode='r+'); Y = np.load(f'{out}/y.npy', mmap_mode='r+'); inf = []
    for i in range(c * CH, min(n, (c + 1) * CH)):
        im, lab, full, info = render(rng, opt); X[i] = im
        Y[i] = np.packbits(full if info['open'] else full * 0, axis=-1); inf.append(info)      # closed eye: empty answer
    return inf

if __name__ == '__main__':
    os.makedirs(out, exist_ok=True)
    np.lib.format.open_memmap(f'{out}/x.npy', 'w+', np.uint8, (n, S, S, 3)); np.lib.format.open_memmap(f'{out}/y.npy', 'w+', np.uint8, (n, 2, S, S // 8))
    with Pool(4) as p: r = p.map(chunk, range((n + CH - 1) // CH), chunksize=1)
    json.dump([a for b in r for a in b], open(f'{out}/info.json', 'w'))
