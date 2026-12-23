// node tests/logic.js     Checks the sentence list, the guessing and the learning.
const { SENTENCES, QUESTIONS, fits } = require("../sentences.js");
const { Guesser } = require("../guesser.js");
const { learnEye, fitModel } = require("../learn.js");
const { predict } = require("../engine/pupil.js");

let failed = 0;
const check = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${text}`); if (!ok) failed++; };
let seed = 1;
const random = () => {                      // mulberry32: simple, and the same every run
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const bell = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());

// Every pair of sentences needs a question that is true for one and not the other.
const stuck = [];
SENTENCES.forEach((a, i) => SENTENCES.slice(i + 1).forEach(b => {
  if (!QUESTIONS.some(q => fits(q, a) !== null && fits(q, b) !== null && fits(q, a) !== fits(q, b))) stuck.push(`"${a.say}" and "${b.say}"`);
}));
check(!stuck.length, `every pair of ${SENTENCES.length} sentences can be told apart ${stuck.join("; ")}`);
const unused = QUESTIONS.filter(q => !SENTENCES.some(s => fits(q, s)));
check(!unused.length, `every question fits a sentence ${unused.map(q => q.ask)}`);

// Plays whole conversations with a person whose answers are misread sometimes.
function play(target, misread, always = null) {
  const g = new Guesser(SENTENCES, QUESTIONS, fits);
  const read = truth => typeof always === "function" ? always() : always !== null ? always : random() < misread ? !truth : truth;
  let answers = 0;
  while (!g.stuck()) {
    if (g.ready()) {
      const k = g.best();
      answers++;
      if (!read(k === target)) { g.reject(k); continue; }
      answers++;
      if (read(k !== target)) { g.reject(k); continue; }
      answers++;
      if (!read(k === target)) { g.reject(k); continue; }
      return { answers, right: k === target };
    }
    const q = g.nextQuestion();
    const truth = fits(QUESTIONS[q], SENTENCES[target]);
    g.hear(q, read(truth === null ? random() < 0.5 : truth) ? 0.9 : 0.1);    // null: they could answer either way
    answers++;
  }
  return { answers, gaveUp: true };
}
for (const misread of [0, 0.05, 0.1, 0.2]) {
  const games = Array.from({ length: 3200 }, (_, i) => play(i % SENTENCES.length, misread));
  const said = games.filter(g => !g.gaveUp), wrong = said.filter(g => !g.right).length;
  const counts = said.map(g => g.answers).sort((a, b) => a - b);
  console.log(`     ${misread * 100}% misread: usually ${counts[counts.length >> 1]} answers, 9 in 10 within ${counts[Math.floor(counts.length * 0.9)]}, ` +
    `said the wrong sentence ${(100 * wrong / games.length).toFixed(2)}%, gave up ${(100 * (games.length - said.length) / games.length).toFixed(1)}%`);
  if (misread === 0) check(said.length === games.length && !wrong, "with perfect answers it always finds the sentence");
  if (misread === 0.1) check(wrong / games.length < 0.02, "with 10% misread it almost never says the wrong sentence");
}

for (const [always, who] of [[false, "never looks near, or is asleep"], [true, "looks stuck on yes"]])
  check(play(0, 0, always).gaveUp, `someone who ${who} is never spoken for`);

// Nobody is answering, but the camera sometimes sees a false yes.
for (const falseYes of [0.1, 0.2]) {
  let spoke = 0;
  for (let i = 0; i < 4000; i++) spoke += !play(0, 0, () => random() < falseYes).gaveUp;
  console.log(`     nobody answering, ${falseYes * 100}% false yes: something was said ${(spoke / 40).toFixed(1)}% of the time`);
}

// Someone is answering, but not on purpose: half asleep, confused, or always unsure.
let meant = 0;
for (let i = 0; i < 4000; i++) meant += !play(0, 0, () => random() < 0.5).gaveUp;
console.log(`     random answers: something was said ${(meant / 40).toFixed(1)}% of the time (mostly "Please stop the questions")`);

// Practice sessions: 6 yes and 6 no. Compare people who can and can't shrink their pupil.
function person(shrink) {
  const rows = [], labels = [];
  for (let i = 0; i < 12; i++) {
    const yes = i % 2, size = yes ? -shrink * (0.7 + 0.6 * random()) : 0, wander = 0.025 * bell();
    rows.push([size * 0.6, size, size, size - 0.02].map(v => v + wander + 0.01 * bell()));
    labels.push(yes);
  }
  return learnEye(rows, labels, predict);
}
const share = shrink => { let n = 0; for (let i = 0; i < 300; i++) n += person(shrink).works; return n / 3; };
const can = share(0.2), cannot = share(0);
check(can > 95, `accepts an eye that shrinks 20%: ${can.toFixed(0)}% of the time`);
check(cannot < 3, `refuses an eye that doesn't shrink: accepted ${cannot.toFixed(1)}% of the time`);

// Looking up and down: people who can, who only half can, and who do nothing.
const { learnGaze, readGaze, GAZE } = require("../gaze.js");
const look = far => Array.from({ length: 34 }, () => far * (0.8 + 0.4 * random()) + 0.05 * bell());
function lookers(up, down) {
  const labels = [1, 0, 1, 0, 1, 0, 1, 0];
  return learnGaze(labels.map(l => look(l ? up : down)), labels);
}
const both = lookers(0.6, -0.9), small = lookers(0.4, -0.6), oneWay = lookers(0.6, 0), still = lookers(0, 0), swapped = lookers(-0.6, 0.8);
check(both.works && small.works, "up/down: accepts big and small looks");
check(!oneWay.works && !still.works, "up/down: refuses someone who can only look one way, or who does nothing");
check(!swapped.works && swapped.flipped, "up/down: notices an upside-down phone");
const read = moves => readGaze(moves, both.model).label;
check(read(look(0.6)) === "yes" && read(look(-0.9)) === "no" && read(look(0)) === "unsure" && read(null) === "unsure", "up/down: reads yes, no and nothing");
check(read([...look(0.6).slice(0, 15), ...look(0)]) === "unsure", "up/down: a quick glance isn't an answer");

// Closing the eye. Pictures 15 times a second, "Yes?" at 0 and "No?" at 3.2 seconds. shut is a list of [from, to].
Object.assign(global, { middleOf: list => [...list].sort((a, b) => a - b)[list.length >> 1], IRIS_SHARE: 0.38 });
const { blinkAt, restingShade, learnBlink } = require("../blink.js");
const watch = (shut, { until = 6.4, away = [9, 9], missing = [9, 9] } = {}) => Array.from({ length: Math.round((until + 1) * 15) }, (_, i) => {
  const t = i / 15 - 1, closed = shut.some(([from, to]) => t >= from && t < to);
  return { t, up: closed ? null : 0, skin: t >= away[0] && t < away[1] ? 0.4 : 0.98, share: closed ? 0.1 : 1, shade: 0.3 + 0.02 * bell() + (closed ? 0.2 : 0) };
}).filter(f => f.t < missing[0] || f.t > missing[1]);
const atYes = (...a) => { const found = watch(...a); return blinkAt(found, restingShade(found, -1, 0), 0, 3); };
check(atYes([[0.8, 1.9]]) === "closed", "closing: a second at the word is an answer");
check(atYes([]) === "none" && atYes([[0.5, 0.75], [1.2, 1.5], [2, 2.3]]) === "none", "closing: normal blinks aren't");
check(atYes([[0.8, 6]], { until: 3 }) === "closing" && atYes([[0.8, 7]]) === "asleep" && atYes([[-0.5, 1]]) === "asleep", "closing: sleeping isn't");
check(atYes([[1, 1.4]], { missing: [1.3, 2.4] }) !== "closed", "closing: a normal blink before the pictures stop isn't");
check(atYes([], { away: [0.5, 2.5] }) === "hidden", "closing: a hand in front of the face isn't");
check(atYes([[3.9, 5]]) === "none", "closing: later, at the other word, doesn't count for this one");
const said = (...reads) => learnBlink(reads.map(read => ({ read })), [1, 0, 1, 0, 1, 0]).works;
check(said("yes", "no", "yes", "no", "yes", "unsure") && !said("yes", "no", "yes", "no", "yes", "yes") && !said("yes", "no", "yes", "unsure", "yes", "unsure"), "closing: practice allows one missed answer and none at the wrong word");
module.exports = { fitModel };
process.exitCode = failed ? 1 : 0;
