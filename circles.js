// Yes and no with only a screen. Two circles, YES and NO, slowly take turns being bright. The pupil shrinks when
// the circle someone looks at gets bright and opens when it gets dark, so its size goes up and down in time
// with that circle. The two circles always add up to the same light, so the room doesn't change.
//
// The idea is from Mathot et al. (2016), "The Mind-Writing Pupil". There, people kept their eyes on the middle
// and only paid attention to one side. Here they look straight at a circle. We have not found a test of
// that with a phone camera, so practice has to show it for each person.

const CIRCLES = {
  HALF: 1.5,           // seconds that one circle stays bright
  FADE: 0.5,           // seconds to change over. Slow, so it never flashes
  TURNS: 4,            // how often each circle gets bright in one answer
  SETTLE: 2,           // seconds with both circles the same before they start, to find the right one
  LAG: 0.9,            // about how far the pupil is behind the light, camera included
  MIN_TRACKED: 0.6,    // this much of the answer must be seen
  LEAST: 0.012,        // the pupil has to swing at least this much (1.2%) either way
  CLEAR: 1.5,          // and yes and no have to be this many times further apart than answers of one kind are
  FAR_ENOUGH: 0.5,     // an answer must be this far from the middle toward yes or no. Looking at neither stays in the middle
};
const answerSeconds = () => 2 * CIRCLES.HALF * CIRCLES.TURNS;

// How bright the circle that starts is, from 0 to 1, this many seconds after the start. The other one is 1 minus this.
function firstLight(t) {
  if (t < 0 || t > answerSeconds()) return 0.5;
  const { HALF, FADE } = CIRCLES, place = t % (2 * HALF), ease = x => { const y = Math.min(1, Math.max(0, x)); return y * y * (3 - 2 * y); };
  if (t < FADE / 2) return 0.5 + 0.5 * ease(2 * t / FADE);
  if (t > answerSeconds() - FADE / 2) return 0.5 * ease((answerSeconds() - t) * 2 / FADE);
  if (place < FADE / 2) return ease(0.5 + place / FADE);
  if (place < HALF + FADE / 2) return ease(0.5 + (HALF - place) / FADE);
  return ease(0.5 + (place - 2 * HALF) / FADE);
}

// How much the pupil goes up and down in time with the circles. Gives back two numbers: how much it moves
// together with the light of YES, and how much a quarter turn later. Slow drift is taken out first.
// trace is a list of {t, ratio}, start is when the circles started, and yesFirst says which was bright first.
function swing(trace, start, yesFirst) {
  const end = answerSeconds(), all = trace.filter(p => p.t >= start + 0.5 && p.t < start + end), seen = all.filter(p => p.ratio !== null);
  if (all.length < 5 * end || seen.length / all.length < CIRCLES.MIN_TRACKED) return null;
  const mean = seen.reduce((s, p) => s + p.ratio, 0) / seen.length, turn = Math.PI / CIRCLES.HALF;
  const parts = t => { const x = 2 * t / end - 1; return [1, x, x * x, Math.sin(turn * t), Math.cos(turn * t)]; };
  const size = 5, m = Array.from({ length: size }, () => new Array(size + 1).fill(0));
  for (const p of seen) {
    const f = parts(p.t - start), y = p.ratio / mean - 1;
    for (let i = 0; i < size; i++) { for (let j = 0; j < size; j++) m[i][j] += f[i] * f[j]; m[i][size] += f[i] * y; }
  }
  for (let i = 0; i < size; i++) {                        // solve for the five amounts
    let best = i;
    for (let k = i + 1; k < size; k++) if (Math.abs(m[k][i]) > Math.abs(m[best][i])) best = k;
    [m[i], m[best]] = [m[best], m[i]];
    if (Math.abs(m[i][i]) < 1e-9) return null;
    for (let k = 0; k < size; k++) if (k !== i) { const f = m[k][i] / m[i][i]; for (let j = i; j <= size; j++) m[k][j] -= f * m[i][j]; }
  }
  const sign = yesFirst ? 1 : -1;
  return [sign * m[3][size] / m[3][3], sign * m[4][size] / m[4][4]];
}

const average = rows => rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);
// What a yes looks like for an average person: the pupil is smallest a while after YES is brightest.
const usual = () => { const a = Math.PI * CIRCLES.LAG / CIRCLES.HALF; return [-Math.cos(a), Math.sin(a)]; };

// Before practice, or with too few answers: assumes the usual delay.
const circleStarter = () => ({ middle: [0, 0], toward: usual(), half: 0.03, sharp: 3 });

// How far an answer is from the middle: 1 is this person's usual yes, -1 their usual no, 0 is neither.
const howFar = (row, model) => row.reduce((s, v, j) => s + (v - model.middle[j]) * model.toward[j], 0) / model.half;

function readCircles(row, model) {
  if (!row) return { label: "unsure", chance: null, why: "too many blinks or lost frames" };
  const far = howFar(row, model), chance = 1 / (1 + Math.exp(-model.sharp * Math.max(-1.2, Math.min(1.2, far))));
  if (Math.abs(far) < CIRCLES.FAR_ENOUGH) return { label: "unsure", chance, far, why: "the change was not clear" };
  return { label: far > 0 ? "yes" : "no", chance, far, why: "" };
}

function fitCircles(rows, labels) {
  const yes = average(rows.filter((_, i) => labels[i])), no = average(rows.filter((_, i) => !labels[i]));
  const gap = yes.map((v, j) => v - no[j]), half = Math.hypot(...gap) / 2;
  return { middle: yes.map((v, j) => (v + no[j]) / 2), toward: gap.map(v => v / (2 * half || 1)), half, sharp: 3 };
}

// Same answer as learnEye: can this eye be used, and what is its model? Each answer is checked with a
// model made from the others, so it can't pass by learning the answers by heart.
function learnCircles(rows, labels) {
  const long = rows.length >= 4 * PRACTICE.CIRCLES, model = fitCircles(rows, labels);
  const fars = rows.map((r, i) => {
    const others = rows.filter((_, k) => k !== i), theirs = labels.filter((_, k) => k !== i);
    return howFar(r, fitCircles(others, theirs)) * (labels[i] ? 1 : -1);
  });
  const right = fars.filter(f => f > 0).length;
  const spread = Math.sqrt(rows.reduce((s, r, i) => s + (howFar(r, model) - (labels[i] ? 1 : -1)) ** 2, 0) / Math.max(1, rows.length - 2));
  const onTime = model.toward.reduce((s, v, j) => s + v * usual()[j], 0) > 0.3;      // a pupil can't be early or far too late
  const clear = 1 / spread, enough = model.half >= CIRCLES.LEAST && onTime;
  const works = enough && clear >= CIRCLES.CLEAR && right >= rows.length - (long ? 2 : 0);
  return { works, more: !works && !long && model.half >= CIRCLES.LEAST / 2 && right >= rows.length - 2, right, of: rows.length, gap: clear, swing: 2 * model.half, model };
}

if (typeof module !== "undefined") module.exports = { CIRCLES, answerSeconds, firstLight, swing, readCircles, fitCircles, learnCircles, circleStarter, howFar };
