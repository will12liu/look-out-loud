// Learns yes and no from one person's practice answers, on the phone itself.
// Same method as train.py in the pupil trainer: scale each feature, then
// logistic regression. Each feature is how much the pupil changed.

const SHAPE = { answer_seconds: 5, min_tracked: 0.5, sure: 0.75 };  // as in the trainer's settings.py
const PRACTICE = {
  EACH: 6,             // this many yes and this many no
  NEEDED: 10,          // out of 12 right on answers it had not seen. Guessing manages this 1 time in 50
  CLEAR_SHRINK: 0.08,  // a yes must also shrink the pupil this much more than a no. Pupils wander about 5% by themselves
};

const middle = list => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// rows is a list of feature lists, labels is a list of 1 (yes) or 0 (no).
function fitModel(rows, labels) {
  const n = rows.length, width = rows[0].length;
  const average = [], spread = [];
  for (let j = 0; j < width; j++) {
    const column = rows.map(r => r[j]), mean = column.reduce((a, b) => a + b) / n;
    average.push(mean);
    spread.push(Math.sqrt(column.reduce((s, v) => s + (v - mean) ** 2, 0) / n) || 1);
  }
  const scaled = rows.map(r => r.map((v, j) => (v - average[j]) / spread[j]));
  const weights = new Array(width).fill(0);
  let bias = 0;
  // Small steps downhill. The "+ weights[j]" part keeps the weights small, so
  // a dozen examples can't make the model wildly sure of itself.
  for (let round = 0; round < 4000; round++) {
    const slope = weights.slice();
    let biasSlope = 0;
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

// Hide one answer, learn from the rest, guess the hidden one. Repeat for all.
function testFairly(rows, labels, predict) {
  return rows.filter((row, i) => {
    const others = rows.filter((_, k) => k !== i), otherLabels = labels.filter((_, k) => k !== i);
    return (predict(row, fitModel(others, otherLabels)).chance > 0.5) === (labels[i] === 1);
  }).length;
}

// Decides whether this eye can be used, and returns its model.
function learnEye(rows, labels, predict) {
  const right = testFairly(rows, labels, predict);
  const lateChange = want => middle(rows.filter((_, i) => labels[i] === want).map(r => r[2]));
  const shrink = lateChange(0) - lateChange(1);
  const needed = Math.ceil(PRACTICE.NEEDED / (2 * PRACTICE.EACH) * rows.length);
  return { works: right >= needed && shrink >= PRACTICE.CLEAR_SHRINK, right, needed, of: rows.length, shrink, model: fitModel(rows, labels) };
}

if (typeof module !== "undefined") module.exports = { fitModel, learnEye, testFairly, SHAPE, PRACTICE };
