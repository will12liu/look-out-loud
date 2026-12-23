"""Prove that pupil.js (runs in the phone) and tracker.py (made the training data) agree.

    python check_js.py some_video.mp4

A model only works live if it gets the same numbers it was trained on. This runs
the same frames through both and compares every pupil size. Needs Node.js.
"""
import json
import subprocess
import sys
from pathlib import Path
import cv2
import numpy as np
import tracker

HERE = Path(__file__).parent
FRAMES = 75

NODE = r"""
const fs = require("fs"), P = require(process.argv[1]);
const [w, h, sw, sh, n, fps] = process.argv.slice(2).map(Number);
const read = size => { const b = Buffer.alloc(size); let k = 0;
  while (k < size) { try { const got = fs.readSync(0, b, k, size - k); if (!got) break; k += got; } catch (e) { if (e.code !== "EAGAIN") throw e; } }
  return b; };
(async () => {
const model = process.argv[8];
const network = model ? await P.loadNetwork(require(process.argv[9]), model) : null;
const t = new P.PupilTracker(network); let spent = 0;
for (let i = 0; i < n; i++) {
  const frame = read(w * h * 4), small = read(sw * sh * 4);
  const area = (l, top, aw, ah) => { const out = new Uint8ClampedArray(aw * ah * 4);
    for (let y = 0; y < ah; y++) out.set(frame.subarray(((top + y) * w + l) * 4, ((top + y) * w + l + aw) * 4), y * aw * 4);
    return out; };
  const start = performance.now();
  await t.addFrame(area, w, h, i / fps, { data: small, width: sw, height: sh });
  spent += performance.now() - start;
}
console.log(JSON.stringify({ ratios: P.choosePupils(t.found).map(r => r.ratio), ms: spent / n }));
})();
"""


def main(path, start=0.0):
    video = cv2.VideoCapture(str(path))
    video.set(cv2.CAP_PROP_POS_MSEC, start * 1000)
    every = max(1, round((video.get(cv2.CAP_PROP_FPS) or 30) / 15))
    frames = []
    while len(frames) < FRAMES:
        ok, frame = video.read()
        if not ok:
            break
        frames.append(frame)
        for _ in range(every - 1):
            video.grab()
    h, w = frames[0].shape[:2]
    scale = tracker.SEARCH_WIDTH / w
    smalls = [cv2.resize(f, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) for f in frames]
    sh, sw = smalls[0].shape[:2]

    found, state = [], tracker.new_state()
    for i, frame in enumerate(frames):
        found.append((i, i / 15, tracker.step(frame, state)))
    rows, _ = tracker.choose_pupils(found)
    python = np.array([r["ratio"] if r["ratio"] else np.nan for r in rows])

    # With the network, Node needs the onnxruntime-web package (npm install onnxruntime-web).
    extra = []
    if tracker.network:
        folder = subprocess.run(["node", "-p", "require.resolve('onnxruntime-web')"], capture_output=True, text=True)
        if folder.returncode:
            sys.exit("Run this first, then try again: npm install onnxruntime-web")
        extra = [str(tracker.MODEL_FILE), folder.stdout.strip()]
    data = b"".join(cv2.cvtColor(p, cv2.COLOR_BGR2RGBA).tobytes() for pair in zip(frames, smalls) for p in pair)
    result = subprocess.run(["node", "-e", NODE, str(HERE.parent / "engine" / "pupil.js"), *map(str, (w, h, sw, sh, len(frames), 15)), *extra],
                            input=data, capture_output=True)
    if result.returncode:
        sys.exit(result.stderr.decode())
    out = json.loads(result.stdout)
    js = np.array([np.nan if r is None else r for r in out["ratios"]])

    both = np.isfinite(python) & np.isfinite(js)
    gap = np.abs(python[both] - js[both])
    print(f"{len(frames)} frames. Read by Python: {np.isfinite(python).sum()}, by JavaScript: {np.isfinite(js).sum()}, by both: {both.sum()}")
    print(f"Pupil size difference: typical {np.median(gap):.3f}, largest {gap.max():.3f} (in iris radii)")
    print(f"JavaScript took {out['ms']:.0f} ms per frame here. It needs to stay under 66 ms to keep up.")
    return gap.max()


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 0)
