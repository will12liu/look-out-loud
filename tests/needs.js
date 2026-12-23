// node tests/needs.js [games]    For each sentence: how many answers it needs, what gets said instead,
// and what happens when the person's real need isn't in the list.
const { SENTENCES, QUESTIONS, fits } = require("../sentences.js");
const { Guesser } = require("../guesser.js");
const GAMES = +process.argv[2] || 1000;
let seed = 7;
const random = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// truth(question) is true, false or null (either way). accepts(k): would they say yes to this sentence?
function play(truth, accepts, misread) {
  const g = new Guesser(SENTENCES, QUESTIONS, fits), hear = t => random() < misread ? !t : t;
  let answers = 0; const offered = [];
  while (!g.stuck()) {
    if (g.ready()) {
      const k = g.best(), ok = accepts(k); offered.push(k);
      if (answers++, !hear(ok)) { g.reject(k); continue; }
      if (answers++, hear(!ok)) { g.reject(k); continue; }
      if (answers++, !hear(ok)) { g.reject(k); continue; }
      return { said: k, answers, offered };
    }
    const q = g.nextQuestion(), t = truth(QUESTIONS[q]);
    g.hear(q, hear(t === null ? random() < 0.5 : t) ? 0.9 : 0.1); answers++;
  }
  return { said: -1, answers, offered };
}
const usual = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const name = k => k < 0 ? "(gave up)" : SENTENCES[k].say;
const tally = (list, n) => { const c = {}; list.forEach(x => c[x] = (c[x] || 0) + 1); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n).map(([x, m]) => `${name(+x)} ${(100 * m / GAMES).toFixed(1)}%`).join(", "); };
const many = f => Array.from({ length: GAMES }, f);

console.log("answers at 0% / 10% misread (middle game, counting the three checks), gave up and wrong at 10%, wrongly offered first at 10%");
const rows = SENTENCES.map((s, k) => {
  const [clean, noisy] = [0, 0.1].map(m => many(() => play(q => fits(q, s), i => i === k, m)));
  const found = noisy.filter(g => g.said === k);
  return { k, a: usual(clean.map(g => g.answers)), b: usual(found.map(g => g.answers)), up: noisy.filter(g => g.said < 0).length, bad: noisy.filter(g => g.said >= 0 && g.said !== k).length,
    lost: clean.filter(g => g.said !== k).length, mix: tally(noisy.flatMap(g => [...new Set(g.offered)]).filter(i => i !== k), 2) };
}).sort((x, y) => y.b - x.b || y.a - x.a);
rows.forEach(r => console.log(`${String(r.a).padStart(3)} ${String(r.b).padStart(3)}  up ${(100 * r.up / GAMES).toFixed(1).padStart(4)}%  wrong ${(100 * r.bad / GAMES).toFixed(1)}%${r.lost ? ` LOST ${r.lost}` : ""}  ${name(r.k)}  <- ${r.mix}`));

// Real needs, written with the same tags. What they would answer to each question.
// settle: sentences they would take as near enough.
const NEEDS = [
  ["My leg hurts", "body pain limb", ["I'm in pain", "My back, arm or leg hurts"]],
  ["I'm hungry", "body ?mouth ?face", []],
  ["I'm tired, let me sleep", "?body ?alone", ["I'd like to be alone"]],
  ["I'm sad", "feeling", []],
  ["I'm angry or frustrated", "feeling frustrated", ["I'm frustrated"]],
  ["I want to pray or see a chaplain", "people ?feeling", []],
  ["I want to go home", "?room ?feeling", []],
  ["I'm dizzy", "body ?head ?sick", []],
  ["I need my medicine", "body ?pain ?nurse", ["Please get the nurse"]],
  ["Don't do that treatment", "?body", []],
  ["Something not on any list", "", []],
];
for (const leaves of [false, true]) for (const m of [0, 0.1]) {
  console.log(`\nneed not in the list, ${m * 100}% misread, refuses wrong sentences, ${leaves ? "takes" : "never takes"} the way out`);
  for (const [need, tags, near] of NEEDS) {
    const ok = k => near.some(n => SENTENCES[k].say.startsWith(n)) || leaves && SENTENCES[k].tags.split(" ").includes("stop");
    const games = many(() => play(q => q.tag === "stop" ? leaves : fits(q, { tags }), ok, m));
    console.log(`${String(usual(games.map(g => g.answers))).padStart(3)} answers  ${need}: ${tally(games.map(g => g.said), 3)}`);
  }
}
