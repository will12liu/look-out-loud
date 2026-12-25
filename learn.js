// Learns yes and no from one person's practice answers, on the phone itself.
// Same method as train.py in the pupil trainer: scale each feature, then
// logistic regression. It starts from a shared starter model, not from
// nothing. Each feature is how much the pupil changed.

const SHAPE = { answer_seconds: 5, min_tracked: 0.5, sure: 0.75 };  // as in the trainer's settings.py
const PRACTICE = {
  EACH: 6,             // this many yes and this many no at first. Twice as many if it's a close call
  PASS: 0.35,          // the gap (see practiceGap) that is good enough after the first 12
  CIRCLES: 3,          // with the two circles: this many yes and this many no at first
  CLOSE: 0.10,         // a gap from here up to PASS is a close call: practice 12 more
  TRIES: 3,            // after this many refusals it stops offering. Trying until it passes would let luck in
  PASS_LONG: 0.30,     // the gap that is good enough after all 24
};

// The starter model from the pupil trainer. It has never seen this person. It
// learned from many people's resting pupils with simulated near looks added.
const STARTER = {
  ...SHAPE,
  average: [-0.0515, -0.1106, -0.1087, -0.1598],
  spread: [0.1018, 0.1431, 0.143, 0.1321],
  weights: [0.4832, -2.5091, -0.0093, -0.5184],
  bias: 0.2658,
};

const middle = list => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// PULL is how hard practice answers have to argue before the model moves away
// from the starter.
const PULL = 3;

// rows is a list of feature lists, labels is a list of 1 (yes) or 0 (no).
function fitModel(rows, labels) {
  const n = rows.length, width = rows[0].length;
  const { average, spread } = STARTER;                 // same scale as the starter, so the weights compare
  const scaled = rows.map(r => r.map((v, j) => (v - average[j]) / spread[j]));
  const weights = [...STARTER.weights];
  let bias = STARTER.bias;
  // Small steps downhill. The PULL part holds each weight near the starter's,
  // so a dozen practice answers can adjust the model but not throw it away.
  for (let round = 0; round < 4000; round++) {
    const slope = weights.map((w, j) => PULL * (w - STARTER.weights[j]));
    let biasSlope = PULL * (bias - STARTER.bias);
    scaled.forEach((r, i) => {
      const total = r.reduce((s, v, j) => s + v * weights[j], bias);
      const miss = 1 / (1 + Math.exp(-total)) - labels[i];
      r.forEach((v, j) => { slope[j] += miss * v; });
      biasSlope += miss;
    });
    for (let j = 0; j < width; j++) weights[j] -= slope[j] * 2 / n / width;
    bias -= biasSlope * 2 / n / width;
  }
  return { ...SHAPE, average, spread, weights, bias, trained_on: n };
}

// The starter model gives every practice answer a chance of yes, from 0 to 1.
// The gap is the average over the near looks minus the average over the far looks.
// Near 0: the pupil does the same thing both times. Near 1: it shrinks every time.
// One huge wobble can't fool it, because a chance never goes above 1.
function practiceGap(rows, labels, predict) {
  const average = want => {
    const chances = rows.filter((_, i) => labels[i] === want).map(r => predict(r, STARTER).chance);
    return chances.reduce((a, b) => a + b) / chances.length;
  };
  return average(1) - average(0);
}

// Decides whether this eye can be used, and returns its own model.
// right and needed are only for the screen and the old tests; gap is what decides.
// more: true means it's a close call. Practice 6 more of each and call this again with all 24.
function learnEye(rows, labels, predict) {
  const long = rows.length >= 4 * PRACTICE.EACH;
  const gap = practiceGap(rows, labels, predict);
  const works = gap >= (long ? PRACTICE.PASS_LONG : PRACTICE.PASS);
  const change = want => middle(rows.filter((_, i) => labels[i] === want).map(r => r[1]));   // 1.5 to 3 seconds
  const model = fitModel(rows, labels);
  const right = rows.filter((r, i) => (predict(r, STARTER).chance > 0.5) === (labels[i] === 1)).length;
  return { works, more: !works && !long && gap >= PRACTICE.CLOSE, gap, right, needed: Math.ceil(rows.length * 10 / 12), of: rows.length, shrink: change(0) - change(1), model };
}

if (typeof module !== "undefined") module.exports = { fitModel, learnEye, practiceGap, SHAPE, PRACTICE, STARTER };
