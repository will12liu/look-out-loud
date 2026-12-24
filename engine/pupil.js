// The same tracker and model as tracker.py and train.py, for the phone's browser.
// If you change a step in one language, change it in the other, then run
// check_js.py to prove they still agree.
//
//   const tracker = new PupilTracker(network);            // network: see loadNetwork
//   await tracker.addFrame(getArea, width, height, seconds, small);  // about 15 times a second
//   const answer = tracker.answer(beepSeconds, model);   // 5 seconds after the beep
//   // answer.label is "yes", "no" or "unsure"
//
// getArea(left, top, width, height) returns the RGBA pixels of that part of the frame.

const IRIS_R = 90, HALF = 170, SIDE = 340, SEARCH_WIDTH = 240, FPS = 15;
const rad = d => d * Math.PI / 180;
const NET = 128;                 // the network's picture is 128 x 128
const DOUBT = 0.05;              // a reading the network doubts more than this is not used
const range = (start, stop, step) => {
  const out = [];
  for (let i = 0; start + i * step < stop - 1e-9; i++) out.push(start + i * step);
  return out;
};
const IRIS_RIGHT = range(-35, 46, 5).map(rad), IRIS_LEFT = range(135, 216, 5).map(rad);
const PUPIL_ANGLES = range(0, 360, 6).map(rad);
// Working out sines and cosines once keeps the live version fast.
const withTrig = angles => angles.map(a => [Math.cos(a), Math.sin(a)]);
const LEFT_TRIG = withTrig(IRIS_LEFT), RIGHT_TRIG = withTrig(IRIS_RIGHT), PUPIL_TRIG = withTrig(PUPIL_ANGLES);
const SIZES = range(0.20, 0.721, 0.01);
const OFFSETS = range(-0.08, 0.081, 0.02).flatMap(y => range(-0.08, 0.081, 0.02).map(x => [x, y]));

const circlePoints = (distances, degrees) =>
  degrees.flatMap(a => distances.map(d => [d * Math.cos(rad(a)), d * Math.sin(rad(a))]));
const INSIDE = circlePoints([0.3, 0.6, 0.85], range(0, 360, 30));
const RIGHT = circlePoints([1.15, 1.35], [-20, -10, 0, 10, 20]);
const LEFT = RIGHT.map(([x, y]) => [-x, y]);

const round = v => Math.floor(v + 0.5);
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
function median(values) {
  if (!values.length) return NaN;
  const s = Float64Array.from(values).sort(), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ---- Finding the eye in the whole frame ----

// small is the frame shrunk to 240 pixels wide: {data (RGBA), width, height}.
function findEyeSmall(small, scale) {
  const { data, width: w, height: h } = small;
  const green = new Float32Array(w * h);         // 3x3 blur of the green channel
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let total = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy < 0 ? 1 : y + dy >= h ? h - 2 : y + dy;
      const xx = x + dx < 0 ? 1 : x + dx >= w ? w - 2 : x + dx;
      total += data[4 * (yy * w + xx) + 1];
    }
    green[y * w + x] = round(total / 9);
  }
  const bright = Float32Array.from(green).sort()[Math.floor(0.9 * green.length)];
  let bestScore = 35 * clamp(bright / 130, 0.15, 1), best = null;      // in a dark picture, edges are weaker too
  for (let r = 8; r < 46; r += 2) {
    const edge = Math.floor(1.4 * r) + 1;
    const steps = points => points.map(([dx, dy]) => Math.floor(dy * r + 0.5) * w + Math.floor(dx * r + 0.5));
    const inside = steps(INSIDE), left = steps(LEFT), right = steps(RIGHT);
    const brightness = (at, list) => {
      let total = 0;
      for (const s of list) total += green[at + s];
      return total / list.length;
    };
    for (let y = edge; y < h - edge; y += 3) for (let x = edge; x < w - edge; x += 3) {
      const at = y * w + x;
      const score = Math.min(brightness(at, left), brightness(at, right)) - brightness(at, inside);
      if (score > bestScore) { bestScore = score; best = [x / scale, y / scale, r / scale]; }
    }
  }
  return best;
}

// ---- Measuring one frame ----

// Cut a square around the eye, resized so the iris radius is IRIS_R.
// Returns red, green and blue as three lists, one number per pixel.
function cutOut(getArea, width, height, [x, y, r]) {
  const s = IRIS_R / r, pad = Math.floor(HALF / s) + 10;
  const left = Math.max(0, Math.trunc(x) - pad), top = Math.max(0, Math.trunc(y) - pad);
  const w = Math.min(width, Math.trunc(x) + pad) - left, h = Math.min(height, Math.trunc(y) + pad) - top;
  if (w < 2 || h < 2) return null;
  const data = getArea(left, top, w, h);
  const k = s < 0.7 ? Math.floor(1 / s) : 1;     // shrinking a lot: average k x k pixels first
  const mirror = (i, n) => i < 0 ? -i : i >= n ? 2 * n - 2 - i : i;
  const pixel = (px, py, c) => {
    if (px < 0 || py < 0 || px >= w || py >= h) return 0;
    if (k === 1) return data[4 * (py * w + px) + c];
    let total = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++)
      total += data[4 * (mirror(py + dy - (k >> 1), h) * w + mirror(px + dx - (k >> 1), w)) + c];
    return total / (k * k);
  };
  const channels = [0, 1, 2].map(() => new Float32Array(SIDE * SIDE));
  for (let v = 0; v < SIDE; v++) for (let u = 0; u < SIDE; u++) {
    const sx = (u - HALF) / s + x - left, sy = (v - HALF) / s + y - top;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    for (let c = 0; c < 3; c++) {
      channels[c][v * SIDE + u] =
        (pixel(x0, y0, c) * (1 - fx) + pixel(x0 + 1, y0, c) * fx) * (1 - fy) +
        (pixel(x0, y0 + 1, c) * (1 - fx) + pixel(x0 + 1, y0 + 1, c) * fx) * fy;
    }
  }
  return channels;
}

const BLUR = (() => {
  const g = range(-8, 9, 1).map(i => Math.exp(-i * i / (2 * 2.5 * 2.5)));
  const total = g.reduce((a, b) => a + b);
  return g.map(v => v / total);
})();

function blur(image) {
  const pass = (from, stepAlong, stepAcross) => {
    const to = new Float32Array(from.length);
    for (let a = 0; a < SIDE; a++) for (let i = 0; i < SIDE; i++) {
      let total = 0;
      for (let k = -8; k <= 8; k++) {
        const j = i + k < 0 ? -(i + k) : i + k >= SIDE ? 2 * SIDE - 2 - i - k : i + k;
        total += BLUR[k + 8] * from[a * stepAcross + j * stepAlong];
      }
      to[a * stepAcross + i * stepAlong] = total;
    }
    return to;
  };
  return pass(pass(image, 1, SIDE), SIDE, 1).map(round);
}

const at = (x, y) => clamp(round(y), 0, SIDE - 1) * SIDE + clamp(round(x), 0, SIDE - 1);

function findIris(green, firstReach = 40) {
  let x = HALF, y = HALF, best;
  let radii = range(Math.floor(IRIS_R * 0.8), Math.floor(IRIS_R * 1.25), 3);
  const side = new Float64Array(IRIS_LEFT.length);
  for (const [reach, step] of [[firstReach, 8], [8, 2]]) {
    best = { score: -Infinity };
    for (let dy = -reach; dy <= reach; dy += step) for (let dx = -reach; dx <= reach; dx += step)
      for (const r of radii) {
        let score = Infinity;
        for (const trig of [LEFT_TRIG, RIGHT_TRIG]) {
          for (let i = 0; i < trig.length; i++) {
            const c = trig[i][0], s = trig[i][1];
            const jump = green[at(x + dx + c * (r + 5), y + dy + s * (r + 5))] - green[at(x + dx + c * (r - 5), y + dy + s * (r - 5))];
            let j = i;                           // insertion sort: quickest for 17 numbers
            while (j > 0 && side[j - 1] > jump) { side[j] = side[j - 1]; j--; }
            side[j] = jump;
          }
          score = Math.min(score, side[trig.length >> 1]);
        }
        if (score > best.score) best = { score, x: x + dx, y: y + dy, r };
      }
    x = best.x; y = best.y;
    radii = range(best.r - 5, best.r + 6, 1);  // the second round only looks near the first answer
  }
  return best;
}

// ---- The neural network ----

// ort is onnxruntime-web, loaded by the page. Give the result to new PupilTracker().
async function loadNetwork(ort, address) {
  ort.env.wasm.numThreads = 1;                 // more needs special server settings
  const session = await ort.InferenceSession.create(address, { executionProviders: ["wasm"] });
  return async image => {
    const out = await session.run({ image: new ort.Tensor("float32", image, [1, 3, NET, NET]) });
    return { chances: out.iris_pupil.data, doubt: out.expected_error.data[0] };
  };
}

// The network gives every pixel a chance of being iris and of being pupil.
// Counting the likely pixels gives both areas, and area = pi * radius squared.
// It also says its doubt: how far off it thinks its own size may be.
async function networkPupil(network, channels, iris) {
  const image = new Float32Array(3 * NET * NET);
  // Like Python's round(): a half goes to the even number.
  const even = v => { const n = round(v); return n - v === 0.5 && n % 2 ? n - 1 : n; };
  const left = even(iris.x) - 128, top = even(iris.y) - 128;
  for (let c = 0; c < 3; c++) for (let y = 0; y < NET; y++) for (let x = 0; x < NET; x++) {
    let total = 0;                             // average each 2 x 2 block
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++)
      total += round(channels[c][clamp(top + 2 * y + dy, 0, SIDE - 1) * SIDE + clamp(left + 2 * x + dx, 0, SIDE - 1)]);
    image[(c * NET + y) * NET + x] = total / 4 / 255;
  }
  const { chances, doubt } = await network(image);
  let irisPixels = 0, pupilPixels = 0, sumX = 0, sumY = 0;
  for (let i = 0; i < NET * NET; i++) {
    if (chances[i] > 0.5) irisPixels++;
    if (chances[NET * NET + i] > 0.5) { pupilPixels++; sumX += i % NET; sumY += Math.floor(i / NET); }
  }
  if (irisPixels < 1000 || pupilPixels < 40) return null;
  return { doubt, size: Math.sqrt(pupilPixels / irisPixels),
           center: [(2 * sumX / pupilPixels + 0.5 - 127.5) / iris.r, (2 * sumY / pupilPixels + 0.5 - 127.5) / iris.r] };
}

async function measure(getArea, width, height, eye, network, reach = 40) {
  const channels = cutOut(getArea, width, height, eye);
  if (!channels) return null;
  const green = blur(channels[1]), red = blur(channels[0]);
  const iris = findIris(green, reach);
  if (iris.score < (network ? 15 : 25)) return null;   // the network double-checks, so it can be less strict

  // Skip the frame if most of the iris is covered by skin.
  const insideIris = new Uint8Array(SIDE * SIDE), values = [];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++)
    if (Math.hypot(x - iris.x, y - iris.y) < 0.92 * iris.r) { insideIris[y * SIDE + x] = 1; values.push(red[y * SIDE + x]); }
  const typical = median(values);
  if (values.filter(v => v > typical + 45).length / values.length > 0.35) return null;
  const back = eye[2] / IRIS_R;
  const result = { irisEdge: iris.score,
                   eye: [eye[0] + (iris.x - HALF) * back, eye[1] + (iris.y - HALF) * back, iris.r * back] };
  if (network) {
    const pupil = await networkPupil(network, channels, iris);
    return pupil ? { ...result, ...pupil } : null;
  }

  // No network, so score circles, after marking what would fool us.
  let bad = red.map((v, i) => v > typical + 28 || !insideIris[i] ? 1 : 0);
  for (const [along, across] of [[1, SIDE], [SIDE, 1]]) {   // grow the marks by 4 pixels
    const wider = new Float32Array(bad.length);
    for (let a = 0; a < SIDE; a++) for (let i = 0; i < SIDE; i++)
      if (bad[a * across + i * along])
        for (let j = Math.max(0, i - 4); j <= Math.min(SIDE - 1, i + 4); j++) wider[a * across + j * along] = 1;
    bad = wider;
  }

  // Score every pupil circle.
  const scores = OFFSETS.map(([ox, oy]) => {
    const cx = iris.x + ox * iris.r, cy = iris.y + oy * iris.r;
    return Float32Array.from(SIZES, size => {
      let total = 0, count = 0;
      for (const [c, s] of PUPIL_TRIG) {
        const r = size * iris.r;
        const out = at(cx + c * (r + 4), cy + s * (r + 4)), inn = at(cx + c * (r - 4), cy + s * (r - 4));
        if (bad[out] || bad[inn]) continue;
        total += clamp(red[out] - red[inn], -12, 12);
        count++;
      }
      const seen = count / PUPIL_ANGLES.length;
      return seen > 0.3 ? total / count * Math.sqrt(seen) : 0;
    });
  });
  return { ...result, scores };
}

// In a real eye, the pupil is well inside the iris and near its middle.
const believable = m => m !== null && m.size < 0.7 && Math.hypot(...m.center) < 0.2 && m.doubt < DOUBT;

// measure(), plus a check that the circle it found really is the iris. In light
// eyes the pupil can be mistaken for it. See measure_iris in tracker.py.
async function measureIris(getArea, width, height, eye, network, reach = 40) {
  const m = await measure(getArea, width, height, eye, network, reach);
  if (m) m.reach = reach;
  if (!network || m === null || believable(m)) return m;
  const [x, y, r] = m.eye;
  let best = null;
  for (const k of [1.6, 2.1, 2.8]) {
    const t = await measure(getArea, width, height, [x, y, r * k], network, 8);
    if (believable(t) && (!best || t.doubt < best.doubt)) best = { ...t, reach: 8 };
  }
  return best;
}

// ---- Using many frames together ----

function smoothestSizes(scores, jumpCost = 0.6) {
  const n = SIZES.length, cameFrom = [];
  let best = new Float64Array(n);
  for (const row of scores) {
    const next = new Float64Array(n), previous = new Int32Array(n);
    for (let s = 0; s < n; s++) {
      let top = -Infinity;
      for (let p = 0; p < n; p++) {
        const total = best[p] - jumpCost * Math.max(Math.abs(s - p) - 1, 0);
        if (total > top) { top = total; previous[s] = p; }
      }
      next[s] = top + row[s];
    }
    cameFrom.push(previous);
    best = next;
  }
  const path = [best.indexOf(Math.max(...best))];
  for (let i = cameFrom.length - 1; i > 0; i--) path.push(cameFrom[i][path[path.length - 1]]);
  return path.reverse();
}

// found is a list of {t, m}, where m is what measure() returned.
function choosePupils(found) {
  const usual = median(found.filter(f => f.m).map(f => f.m.eye[2]));
  found = found.map(f => ({ t: f.t, m: f.m && f.m.eye[2] / usual > 0.75 && f.m.eye[2] / usual < 1.33 ? f.m : null }));
  const good = found.filter(f => f.m);
  if (!good.length) return found.map(f => ({ t: f.t, ratio: null }));   // also when half the sizes are twice the other half
  if (good[0].m.size) {                        // the network measured these: just steady them
    return found.map((f, i) => {
      const around = found.slice(Math.max(0, i - 3), i + 4).filter(g => g.m).map(g => g.m.size);
      return { t: f.t, ratio: f.m && around.length >= 4 ? median(around) : null };   // a lone reading is a mistake
    });
  }
  const votes = OFFSETS.map((_, i) => good.reduce((sum, f) => sum + Math.max(...f.m.scores[i]), 0));
  const center = OFFSETS[votes.indexOf(Math.max(...votes))];
  const near = OFFSETS.map((o, i) => i).filter(i => Math.hypot(OFFSETS[i][0] - center[0], OFFSETS[i][1] - center[1]) < 0.035);
  const rows = found.map(f => SIZES.map((_, s) => f.m ? Math.max(...near.map(i => f.m.scores[i][s])) : 0));
  const path = smoothestSizes(rows);
  return found.map((f, i) => ({ t: f.t, ratio: f.m && rows[i][path[i]] > 1 ? SIZES[path[i]] : null }));
}

// ---- The trained model ----

function makeFeatures(trace, beep, model) {
  const end = model.answer_seconds;
  const part = (from, to) => trace.filter(p => p.ratio !== null && p.t - beep >= from && p.t - beep < to).map(p => p.ratio);
  const all = trace.filter(p => p.t - beep >= -2 && p.t - beep < end);
  const readings = part(-2, end), before = median(part(-2, 0.2));
  if (!all.length || readings.length / all.length < model.min_tracked) return null;
  const during = part(0.5, end).map(v => v / before - 1).sort((a, b) => a - b);
  if (!during.length) return null;
  const spot = 0.1 * (during.length - 1), low = Math.floor(spot);
  const smallest = during[low] + (spot - low) * ((during[low + 1] ?? during[low]) - during[low]);
  const features = [[0.5, 1.5], [1.5, 3], [3, end]].map(([a, b]) => median(part(a, b)) / before - 1).concat(smallest);
  return features.every(Number.isFinite) ? features : null;
}

function predict(features, model) {
  if (!features) return { label: "unsure", chance: null, why: "too many blinks or lost frames" };
  const total = features.reduce((sum, f, i) => sum + model.weights[i] * (f - model.average[i]) / model.spread[i], model.bias);
  const chance = 1 / (1 + Math.exp(-total));     // squeeze any number into 0 to 1
  if (Math.max(chance, 1 - chance) < model.sure) return { label: "unsure", chance, why: "the change was not clear" };
  return { label: chance > 0.5 ? "yes" : "no", chance, why: "" };
}

// ---- The quick way: let the network follow the eye itself ----

// The network finds the iris as well as the pupil, so with a network there is no need for the blurs
// and the circle search above. They cost several times more than the network, and they expect a
// round iris, while from the side it is oval.
const REACH = 1.4;               // the network's picture reaches 1.4 iris radii from the middle

// Cuts a square straight to 128 x 128. Shrinking averages several pixels, so fine detail doesn't flicker.
function netPicture(getArea, width, height, [x, y, r]) {
  const step = 2 * REACH * r / NET, from = v => v - REACH * r;
  const left = Math.max(0, Math.floor(from(x)) - 1), top = Math.max(0, Math.floor(from(y)) - 1);
  const w = Math.min(width, Math.ceil(x + REACH * r) + 2) - left, h = Math.min(height, Math.ceil(y + REACH * r) + 2) - top;
  if (!(r > 6) || w < 8 || h < 8) return null;
  const data = getArea(left, top, w, h), n = clamp(Math.round(step), 2, 4), image = new Float32Array(3 * NET * NET);
  // For each sample: the two nearest pixels and how much the second one counts.
  const samples = (start, size) => Array.from({ length: NET * n }, (_, i) => {
    const v = clamp(start + (i + 0.5) * step / n - 0.5, 0, size - 1), a = Math.min(Math.floor(v), size - 2);
    return [a, v - a];
  });
  const across = samples(from(x) - left, w), down = samples(from(y) - top, h), share = 1 / (n * n * 255);
  down.forEach(([y0, fy], j) => {
    const out = Math.floor(j / n) * NET, row = 4 * y0 * w;
    for (let i = 0; i < across.length; i++) {
      const [x0, fx] = across[i], at = row + 4 * x0, to = out + Math.floor(i / n);
      const a = (1 - fx) * (1 - fy) * share, b = fx * (1 - fy) * share, c = (1 - fx) * fy * share, d = fx * fy * share;
      for (let k = 0; k < 3; k++)
        image[k * NET * NET + to] += a * data[at + k] + b * data[at + 4 + k] + c * data[at + 4 * w + k] + d * data[at + 4 * w + 4 + k];
    }
  });
  return brighten(image);
}

// The network learned from well-lit eyes. In a dark picture, make the brightest parts (skin, white of the eye) as bright as there.
function brighten(image) {
  const some = Float32Array.from({ length: 1024 }, (_, i) => image[i * 48 + i % 48]).sort(), bright = some[Math.floor(0.9 * some.length)];
  const gain = Math.min(8, 0.6 / Math.max(bright, 0.01));
  if (gain > 1) for (let i = 0; i < image.length; i++) image[i] = Math.min(1, image[i] * gain);
  return image;
}

// One look: where the iris and the pupil are, or null if there is no iris in the square.
async function look(getArea, width, height, eye, network) {
  const image = netPicture(getArea, width, height, eye);
  if (!image) return null;
  const { chances, doubt } = await network(image), [x, y, r] = eye, step = 2 * REACH * r / NET;
  const disc = start => {
    let n = 0, sx = 0, sy = 0;
    for (let i = 0; i < NET * NET; i++) if (chances[start + i] > 0.5) { n++; sx += i % NET; sy += Math.floor(i / NET); }
    return { n, x: x + (sx / n - 63.5) * step, y: y + (sy / n - 63.5) * step, r: Math.sqrt(n / Math.PI) * step };
  };
  const iris = disc(0), pupil = disc(NET * NET);
  if (iris.n < 600) return null;
  // The network guesses the hidden part of a covered pupil. If nearly all of it is covered by a lid, don't count it.
  const red = image.subarray(0, NET * NET), level = (list, share) => list.sort()[Math.floor(share * (list.length - 1))];
  const inPupil = red.filter((_, i) => chances[NET * NET + i] > 0.5), dark = level(red.filter((_, i) => chances[i] > 0.5), 0.03), skin = level(red.slice(), 0.75);
  if (inPupil.length && inPupil.reduce((n, v) => n + (v > (dark + skin) / 2), 0) > 0.7 * inPupil.length) return null;
  return { eye: [iris.x, iris.y, iris.r], doubt, irisEdge: 0, size: pupil.n < 12 ? 0 : pupil.r / iris.r,
           center: [(pupil.x - iris.x) / iris.r, (pupil.y - iris.y) / iris.r],
           off: Math.max(Math.hypot(iris.x - x, iris.y - y) / r, 2 * Math.abs(Math.log(iris.r / r))) };   // how badly the square was placed
}

const sound = m => m !== null && m.size > 0.08 && m.size < 0.75 && Math.hypot(...m.center) < 0.25 && m.doubt < DOUBT;

// Usually one look. If the eye has moved a lot, a second look from the right place.
async function follow(getArea, width, height, eye, network) {
  let m = await look(getArea, width, height, eye, network);
  if (m && m.off > 0.2) m = await look(getArea, width, height, m.eye, network);
  // The eye moved out of the square: look around the same spot in a wider one.
  if (!m) {
    const wide = await look(getArea, width, height, [eye[0], eye[1], eye[2] * 1.7], network);
    if (wide && wide.doubt < 0.2 && wide.eye[2] / eye[2] > 0.7 && wide.eye[2] / eye[2] < 1.4) m = await look(getArea, width, height, wide.eye, network);
  }
  return m;
}

// For a new eye. The search can take a pupil for the iris or miss the size, so try a few and keep the surest.
async function firstLook(getArea, width, height, [x, y, r], network) {
  let best = null;
  for (const k of [1, 1.5, 2.2]) {
    const m = await follow(getArea, width, height, [x, y, r * k], network);
    if (sound(m) && (!best || m.doubt < best.doubt)) best = m;
    if (best && best.doubt < DOUBT / 2) break;
  }
  return best;
}

class PupilTracker {
  constructor(network = null) { this.network = network; this.searches = true; this.found = []; this.eye = null; this.reach = 40; this.lost = 0; this.count = 0; }

  // small is needed when wantsSmall() says so: the frame shrunk to 240 pixels wide.
  // With the network only a lost eye needs a search, and only a few times a second, because it is slow.
  wantsSmall() { return !this.searches ? false : this.network ? !this.eye || (this.lost > 2 && this.lost % 3 === 0) : this.count % FPS === 0 || this.lost > FPS >> 1; }

  async addFrame(getArea, width, height, seconds, small) {
    if (this.network) {
      let m = this.eye ? await follow(getArea, width, height, this.eye, this.network) : null;
      // Too much doubt to use the pupil's size, but good enough to keep up with an eye that moves.
      const near = m && !sound(m) && m.doubt < 3 * DOUBT && m.size && m.off < 0.5 ? m.eye : null;
      if (!sound(m)) m = null;
      const fresh = !m && small && this.wantsSmall() ? findEyeSmall(small, SEARCH_WIDTH / width) : null;
      if (fresh) m = await firstLook(getArea, width, height, fresh, this.network);
      this.keep(m, seconds);
      if (near && !m) this.eye = near;
      return m;
    }
    let m = this.eye ? await measureIris(getArea, width, height, this.eye, this.network, this.reach) : null;
    if (small && this.wantsSmall()) {
      const fresh = findEyeSmall(small, SEARCH_WIDTH / width);
      const again = fresh ? await measureIris(getArea, width, height, fresh, this.network) : null;
      if (again && (!m || again.irisEdge > m.irisEdge + 5)) m = again;
    }
    return this.keep(m, seconds);
  }

  keep(m, seconds) {
    if (m) { this.eye = m.eye; this.reach = m.reach; this.lost = 0; } else this.lost++;
    this.count++;
    this.found.push({ t: seconds, m });
    this.found = this.found.filter(f => f.t > seconds - 30);   // 30 seconds is plenty
    return m;
  }

  // Pupil sizes from the last few seconds, for drawing.
  recent(seconds) {
    const newest = this.found.length ? this.found[this.found.length - 1].t : 0;
    return choosePupils(this.found.filter(f => f.t > newest - seconds));
  }

  answer(beepSeconds, model) {
    const trace = choosePupils(this.found);
    return { ...predict(makeFeatures(trace, beepSeconds, model), model), trace };
  }
}

const exported = { PupilTracker, look, firstLook, loadNetwork, measure, findEyeSmall, choosePupils, makeFeatures, predict, SEARCH_WIDTH };
if (typeof module !== "undefined") module.exports = exported; else Object.assign(globalThis, exported);
