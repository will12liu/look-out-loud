// Narrows many sentences down to one, using answers that are sometimes wrong.
//
// Every sentence has a chance, and the chances add up to 1. A "yes" raises the
// sentences it fits and lowers the rest, but never to zero, so a wrong answer
// can be undone by later ones. This is Bayes' rule.

const GUESS = {
  READY: 0.9,          // offer a sentence once it is this likely
  READY_URGENT: 0.6,   // offer an urgent one sooner; the three checks still guard it
  SENSE: 2,            // the answers must fit a sentence 4 times (2 doublings) better than coin flips would
  SENSE_URGENT: 0,     // for an urgent one, no worse than coin flips is enough
  MOST_TRUST: 0.9,     // never believe one answer more than this
  GIVE_UP_ANSWERS: 40, // stop after this many answers
  GIVE_UP_REJECTED: 3, // or after this many refused sentences
};

// How uncertain a yes/no with chance p is: 1 for a coin flip, 0 for a sure thing.
const uncertainty = p => p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);

class Guesser {
  constructor(sentences, questions, fits) {
    this.sentences = sentences;
    this.questions = questions;
    this.table = questions.map(q => sentences.map(s => fits(q, s)));
    this.chances = sentences.map(s => s.likely || 1);
    this.scale(() => 1);                              // makes them add up to 1
    this.asked = [];
    this.rejected = 0;
    this.sense = 0;          // goes up when answers agree with each other, down when they clash
    this.exit = -1;          // set when they ask to stop: offer that sentence at once
  }

  // The question whose answer should teach us the most.
  nextQuestion() {
    const trust = GUESS.MOST_TRUST;
    const n = this.asked.length;
    const due = this.questions.findIndex(q => q.at === n || (q.every && n > 0 && n % q.every === 0));
    if (due >= 0) return due;
    let best = -1, most = -1;
    this.table.forEach((row, i) => {
      if (this.asked.slice(-3).includes(i)) return;   // don't repeat right away
      let yes = 0, noise = 0;       // chance of hearing a yes, and how much of the answer is noise
      row.forEach((fit, k) => {
        const p = fit === null ? 0.5 : fit ? trust : 1 - trust;
        yes += this.chances[k] * p;
        noise += this.chances[k] * uncertainty(p);
      });
      const learned = uncertainty(yes) - noise;
      if (learned > most + 1e-9) { most = learned; best = i; }
    });
    return best;
  }

  // chanceYes is how sure the pupil model is that the answer was yes, 0 to 1.
  hear(question, chanceYes) {
    const c = Math.min(GUESS.MOST_TRUST, Math.max(1 - GUESS.MOST_TRUST, chanceYes));
    this.asked.push(question);
    if (this.questions[question].every && chanceYes > 0.5) this.exit = this.table[question].indexOf(true);
    this.sense += Math.log2(2 * this.scale(k => this.table[question][k] === null ? 0.5 : this.table[question][k] ? c : 1 - c));
  }

  // The person refused this sentence at the final check.
  reject(k) {
    if (k === this.exit) this.exit = -1; else this.rejected++;
    this.sense += Math.log2(this.scale(i => i === k ? 0.05 : 1));
  }

  scale(by) {
    const changed = this.chances.map((p, k) => p * by(k));
    const total = changed.reduce((a, b) => a + b);
    this.chances = changed.map(p => p / total);
    return total;
  }

  best() { return this.exit >= 0 ? this.exit : this.chances.indexOf(Math.max(...this.chances)); }
  ready() {
    if (this.exit >= 0) return true;
    const urgent = this.sentences[this.best()].urgent, likely = this.chances[this.best()];
    return urgent ? likely >= GUESS.READY_URGENT && this.sense >= GUESS.SENSE_URGENT : likely >= GUESS.READY && this.sense >= GUESS.SENSE;
  }
  stuck() { return this.asked.length >= GUESS.GIVE_UP_ANSWERS || this.rejected >= GUESS.GIVE_UP_REJECTED; }

  top(n) {
    return this.sentences.map((s, k) => ({ say: s.say, chance: this.chances[k] }))
      .sort((a, b) => b.chance - a.chance).slice(0, n);
  }
}

if (typeof module !== "undefined") module.exports = { Guesser, GUESS };
