// Follows one eye as it looks up and down. The pupil's size doesn't matter here.
//
// It works on a small gray picture around the eye, scaled so the iris is always
// the same size, and centered on where the eye was when it was resting ("home").
// In every frame it finds two things:
//   1. how far the iris moved from home,
//   2. how far the skin around the eye moved. If the head or the phone moves,
//      both move together, so only the difference counts as looking.
// Distances are in iris radiuses (about 6 mm). Up is positive.

const PATCH_R = 16;                     // the iris radius in the small picture
const PATCH = 160;                      // its width and height: 5 iris radiuses each way
const MIDDLE = PATCH / 2;
const LOOK_UP_DOWN = 1.5, LOOK_SIDE = 1.2;   // how far to search for the iris
const LOOK_FAR = 2.2;                   // or this far all around, when an iris that can't be found means the eye is closed
const HEAD_REACH = 1.0;                 // how far to search for the skin, from where it was in the last picture
const HEAD_FAR = 3;                     // the head moved further than this: stop trusting it
const FAINT = 8;                        // the iris edge must be at least this much darker than the white
const FADED = 0.25;                     // and at least this share of how clear it was at rest
const IRIS_SHARE = 0.38;                // the eye model must see at least this much of a full iris at the spot
const SAME_SKIN = 0.75;                 // below this match, the head turned or something is in the way
const SAME_MOVE = 0.3;                  // all parts of the skin must have moved up or down alike, within this many iris radiuses
const GAZE = {
  answer_seconds: 3,
  start: 0.7,          // the eyes need this long to get there
  min_tracked: 0.5,    // share of pictures where both the iris and the skin were found
  held: 0.7,           // share of the answer that must be past the line, so a glance doesn't count
  CLEAR: 0.3,          // a look must move the iris at least this far, about 2 mm
  CLEAR_DOWN: 0.4,     // further for down, because a drooping lid can look a bit like it
  EACH: 4,             // practice: this many up and this many down
  MISSES: 1,           // practice answers that may be unclear. None may be backwards
};
const EDGE_ANGLES = [-30, -20, -10, 0, 10, 20, 30, 40].map(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);

// rgba is a PATCH x PATCH picture. Green shows brown irises best, red shows blue ones.
function grayPatch(rgba) {
  const gray = new Float32Array(PATCH * PATCH);
  for (let i = 0; i < gray.length; i++) gray[i] = (rgba[4 * i] + rgba[4 * i + 1]) / 2;
  return gray;
}

const middleOf = list => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// The iris is a dark disc with something brighter on its left and right.
// The lids can hide its top and bottom, so only the sides are used.
function irisAt(gray, x, y, r) {
  const at = (px, py) => gray[Math.round(py) * PATCH + Math.round(px)];
  let worst = Infinity;
  for (const side of [-1, 1]) {
    const jumps = EDGE_ANGLES.map(([c, s]) => at(x + side * c * (r + 2.5), y + s * (r + 2.5)) - at(x + side * c * (r - 2.5), y + s * (r - 2.5)));
    worst = Math.min(worst, middleOf(jumps));
  }
  return worst;
}

// Gives back {x, y, score}: how far the iris is from the middle, in pixels.
// far searches a larger area. not is a spot to stay away from, when the first try turned out to be something else.
function findIrisNear(gray, far = false, not = null) {
  let best = { score: -Infinity, x: 0, y: 0, r: PATCH_R };
  const tryAt = (x, y, r) => {
    if (not && Math.hypot(x - not.x, y - not.y) < PATCH_R) return;
    const score = irisAt(gray, MIDDLE + x, MIDDLE + y, r);
    if (score > best.score) best = { score, x, y, r };
  };
  const up = 2 * Math.round((far ? LOOK_FAR : LOOK_UP_DOWN) * PATCH_R / 2), side = 2 * Math.round((far ? LOOK_FAR : LOOK_SIDE) * PATCH_R / 2);
  for (let y = -up; y <= up; y += 2) for (let x = -side; x <= side; x += 2) for (const r of [PATCH_R - 1, PATCH_R + 1]) tryAt(x, y, r);
  const { x, y } = best;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) for (const r of [PATCH_R - 1, PATCH_R, PATCH_R + 1]) tryAt(x + dx, y + dy, r);
  return best;
}

// Asks the eye model how much iris it sees at a spot: 0 is none, about 1 is a whole one.
// Eyebrows and closed lids can look like an iris to the edge search, but not to the model.
async function irisShare(network, rgba, { x, y, r }) {
  const side = 128, big = 45, image = new Float32Array(3 * side * side);     // the model expects an iris radius of 45
  for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) {
    const px = Math.min(PATCH - 1.01, Math.max(0, MIDDLE + x + (u - 63.5) * r / big)), py = Math.min(PATCH - 1.01, Math.max(0, MIDDLE + y + (v - 63.5) * r / big));
    const left = Math.floor(px), top = Math.floor(py), fx = px - left, fy = py - top, i = 4 * (top * PATCH + left);
    for (let c = 0; c < 3; c++)
      image[(c * side + v) * side + u] = ((rgba[i + c] * (1 - fx) + rgba[i + 4 + c] * fx) * (1 - fy) + (rgba[i + 4 * PATCH + c] * (1 - fx) + rgba[i + 4 * PATCH + 4 + c] * fx) * fy) / 255;
  }
  const { chances } = await network(image);
  let seen = 0;
  for (let i = 0; i < side * side; i++) if (chances[i] > 0.5) seen++;
  return seen / (Math.PI * big * big);
}

// How bright the spot is, next to the skin: an iris is much darker than a closed lid.
function spotShade(gray, { x, y, r }) {
  let sum = 0, n = 0;
  for (let v = Math.round(-0.3 * r); v <= 0.7 * r; v++) for (let u = Math.round(-0.7 * r); u <= 0.7 * r; u++)
    if (u * u + v * v <= 0.5 * r * r) { sum += gray[Math.round(MIDDLE + y + v) * PATCH + Math.round(MIDDLE + x + u)]; n++; }
  const skin = [];
  for (const piece of SKIN) for (let k = 0; k < piece.length; k += 9) { const i = piece[k], n = PATCH / 2; const v = gray[2 * Math.floor(i / n) * PATCH + 2 * (i % n)]; if (v > 2) skin.push(v); }   // pure black is outside the camera picture
  return skin.length ? sum / n / middleOf(skin) : 1;
}

// ---- How far the skin moved ----

// Half size is enough for skin, and four times faster.
function halve(gray) {
  const n = PATCH / 2, small = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = 2 * y * PATCH + 2 * x;
    small[y * n + x] = (gray[i] + gray[i + 1] + gray[i + PATCH] + gray[i + PATCH + 1]) / 4;
  }
  return small;
}

// Only the cheek and the sides. The lids and the eyebrow move when the eye looks up or down.
// They come in four pieces: left and right, high and low.
const SKIN = (() => {
  const n = PATCH / 2, r = PATCH_R / 2, edge = HEAD_REACH * r + 1, pieces = [[], [], [], []];
  for (let y = edge; y < n - edge; y++) for (let x = edge; x < n - edge; x++) {
    const across = (x - n / 2) / r, down = (y - n / 2) / r;
    if (down > 2.2 || (Math.abs(across) > 3 && down > -1)) pieces[(across > 0 ? 1 : 0) + (down > 2 ? 2 : 0)].push(y * n + x);
  }
  return pieces;
})();
// All of it, and then the left, the right and the high pieces by themselves.
const SKIN_PARTS = [[0, 1, 2, 3], [0, 2], [1, 3], [0, 1]];

// Slides the resting picture over this one and keeps the place where they agree best.
// Gives back {x, y, match, together} in the pixels of the big picture. match is 1 when they
// agree perfectly. together is false if the parts moved differently, like when a hand slides
// over the cheek, or when the skin is too smooth to tell how it moved.
function findSkin(rest, small) {
  const n = PATCH / 2, reach = Math.round(HEAD_REACH * PATCH_R / 2), wide = 2 * reach + 1;
  const old = SKIN.map(piece => piece.reduce(([sum, squares], i) => [sum + rest[i], squares + rest[i] * rest[i]], [0, 0]));
  const scores = SKIN_PARTS.map(() => new Float32Array(wide * wide));
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const slide = dy * n + dx, sums = SKIN.map(piece => {
      let sum = 0, squares = 0, both = 0;
      for (let k = 0; k < piece.length; k++) { const i = piece[k], v = small[i + slide]; sum += v; squares += v * v; both += v * rest[i]; }
      return [sum, squares, both];
    });
    SKIN_PARTS.forEach((part, p) => {
      let size = 0, a = 0, aa = 0, b = 0, bb = 0, ab = 0;
      for (const i of part) { size += SKIN[i].length; a += old[i][0]; aa += old[i][1]; b += sums[i][0]; bb += sums[i][1]; ab += sums[i][2]; }
      scores[p][(dy + reach) * wide + dx + reach] = (ab - a * b / size) / Math.sqrt(Math.max(1e-6, (aa - a * a / size) * (bb - b * b / size)));
    });
  }
  // Between pixels: the top of a curve through the best one and its neighbors.
  const top = (a, b, c) => a + c - 2 * b === 0 ? 0 : (a - c) / (2 * (a + c - 2 * b));
  const [all, ...parts] = scores.map(score => {
    let at = 0;
    for (let i = 1; i < score.length; i++) if (score[i] > score[at]) at = i;
    const x = at % wide, y = (at - x) / wide;
    return {
      match: score[at],
      x: 2 * (x - reach + (x > 0 && x < wide - 1 ? top(score[at - 1], score[at], score[at + 1]) : 0)),
      y: 2 * (y - reach + (y > 0 && y < wide - 1 ? top(score[at - wide], score[at], score[at + wide]) : 0)),
    };
  });
  return { ...all, together: parts.every(p => Math.abs(p.y - all.y) < SAME_MOVE * PATCH_R) };
}

// ---- One answer ----

class GazeTracker {
  // far: search further for the iris, see LOOK_FAR.
  constructor(far = false) { this.far = far; this.home = null; this.rest = null; this.found = []; }

  // eye is [x, y, radius] in camera pixels, while they rest. Everything is compared with this.
  // off is how far the eye already was from looking straight ahead, see offCenter.
  setHome(eye, off = 0) { this.home = eye; this.off = off; this.rest = null; this.found = []; this.drift = [0, 0]; }

  // How far the eye is from where it rested when home was set, or null if that can't be told.
  // If they are still looking up from the last answer, coming back down must not count as down.
  offCenter() {
    if (!this.home || !this.found.length) return null;
    const first = this.found[0].t, last = this.found[this.found.length - 1].t;
    const usual = seen => seen.length < 3 ? null : middleOf(seen.map(f => f.up));
    const seen = this.found.filter(f => f.up !== null), before = usual(seen.filter(f => f.t <= first + 1.5));
    const after = usual(seen.filter(f => f.t > last - 1.5).slice(-5));
    return before === null || after === null || last - first < 2 ? null : this.off + after - before;
  }

  // The square of the camera picture that addPatch wants, shrunk to PATCH x PATCH.
  // It moves along with the head, so a slow slide never leaves the picture.
  square() {
    const [x, y, r] = this.home, scale = r / PATCH_R, half = MIDDLE * scale;
    return [x + this.drift[0] * scale - half, y + this.drift[1] * scale - half, 2 * half];
  }

  // network is the eye model from engine/. Without it, up and down still work, but less surely.
  async addPatch(rgba, seconds, network = null) {
    const home = this.home, gray = grayPatch(rgba), small = halve(gray);
    let iris = findIrisNear(gray, this.far), real = iris.score > FAINT, share = null;
    if (real && network && (share = await irisShare(network, rgba, iris)) < IRIS_SHARE) {
      iris = findIrisNear(gray, this.far, iris);                // something else had stronger edges: try the next best spot
      real = iris.score > FAINT && (share = Math.max(share, await irisShare(network, rgba, iris))) >= IRIS_SHARE;
    }
    if (home !== this.home) return;                   // a new question started meanwhile
    if (!this.rest) {
      if (!real) return;                              // a blink: wait for an open eye
      this.rest = small;
      this.clear = iris.score;
    }
    const skin = findSkin(this.rest, small);
    if (real) this.clear = Math.max(this.clear, iris.score);
    const still = skin.match > SAME_SKIN && skin.together && Math.max(Math.abs(skin.x), Math.abs(skin.y)) < 0.95 * HEAD_REACH * PATCH_R;
    const open = real && (network || iris.score > FADED * this.clear);
    // up is compared with the skin, seen is where the iris is in the camera picture.
    // shut: the face is in view, but there is no iris in it.
    this.found.push({ t: seconds, up: still && open ? (skin.y - iris.y) / PATCH_R : null, seen: -(this.drift[1] + iris.y) / PATCH_R, shut: still ? !real : null, skin: skin.match, share, shade: spotShade(gray, iris) });
    if (skin.match > SAME_SKIN) {
      const next = [this.drift[0] + skin.x, this.drift[1] + skin.y];
      if (Math.hypot(...next) < HEAD_FAR * PATCH_R) this.drift = next;
    }
  }

  // Steadied positions: up is positive, null means it couldn't be measured.
  trace() {
    return this.found.map((f, i) => {
      const around = this.found.slice(Math.max(0, i - 2), i + 3).filter(g => g.up !== null).map(g => g.up);
      return { t: f.t, seen: f.seen, up: f.up !== null && around.length >= 3 ? middleOf(around) : null };
    });
  }
}

// What the eye did after the tone: a list of how far it was from its resting place.
// null if too much of it couldn't be seen, or if the eye wasn't resting before the tone.
// The smaller of two numbers counts: how far the iris moved compared with the skin, and how far
// it moved in the camera picture. If only the skin moved, nobody looked anywhere.
// Pictures where the eye was hidden count as not looking, so half an answer isn't enough.
function gazeMoves(trace, tone) {
  const part = (from, to) => trace.filter(p => p.t - tone >= from && p.t - tone < to);
  const known = list => list.filter(p => p.up !== null), share = list => known(list).length / list.length;
  const before = part(-1.5, 0.2), after = part(GAZE.start, GAZE.answer_seconds);
  if (!before.length || share(before) < GAZE.min_tracked) return null;
  // If the camera stopped sending pictures, nobody knows what happened meanwhile.
  if (after.length < 0.6 * before.length / 1.7 * (GAZE.answer_seconds - GAZE.start) || share(after) < GAZE.min_tracked) return null;
  const up = middleOf(known(before).map(p => p.up)), seen = middleOf(known(before).map(p => p.seen));
  if (known(before).filter(p => Math.abs(p.up - up) < GAZE.CLEAR).length < 0.8 * known(before).length) return null;
  return after.map(p => {
    if (p.up === null) return 0;
    const a = p.up - up, b = p.seen - seen;
    return a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b;
  });
}

// model has two lines: past model.up is yes, past model.down is no, between them is no answer.
function readGaze(moves, model) {
  if (!moves) return { label: "unsure", chance: null, why: "too many blinks or lost frames" };
  const share = test => moves.filter(test).length / moves.length;
  if (share(v => v > model.up) >= GAZE.held) return { label: "yes", chance: 0.95, why: "" };
  if (share(v => v < model.down) >= GAZE.held) return { label: "no", chance: 0.05, why: "" };
  return { label: "unsure", chance: 0.5, why: "the change was not clear" };
}

// rows is a list of gazeMoves results, labels a list of 1 (up) or 0 (down).
// Puts the lines halfway to where this person usually looks.
function learnGaze(rows, labels) {
  const usual = want => middleOf(rows.filter((_, i) => labels[i] === want).map(middleOf));
  const up = usual(1), down = usual(0);
  const model = { up: Math.max(GAZE.CLEAR, up / 2), down: Math.min(-GAZE.CLEAR_DOWN, down / 2) };
  const read = rows.map(r => readGaze(r, model).label), wanted = labels.map(l => l ? "yes" : "no");
  const right = read.filter((r, i) => r === wanted[i]).length;
  const backwards = read.filter((r, i) => r !== "unsure" && r !== wanted[i]).length;
  return { works: !backwards && right >= rows.length - GAZE.MISSES, more: false, right, of: rows.length, up, down, flipped: up < -GAZE.CLEAR && down > GAZE.CLEAR, model };
}

if (typeof module !== "undefined") module.exports = { GazeTracker, gazeMoves, readGaze, learnGaze, GAZE, PATCH, PATCH_R };
