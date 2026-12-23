// The demo: you answer for a drawn eye. The pupil is made up, but the numbers
// it gives go through the same yes/no code as a real eye.

const REST_SIZE = 0.46, NEAR_SIZE = 0.35, RATE = 15;

// Two seconds before the tone and five after, like a real answer.
function drawnTrace(near, random = Math.random) {
  const trace = [], shrink = near ? (REST_SIZE - NEAR_SIZE) * (0.75 + 0.5 * random()) : 0;
  let size = REST_SIZE, wander = 0;
  for (let i = -2 * RATE; i < SHAPE.answer_seconds * RATE; i++) {
    size += ((i > RATE * 0.4 ? REST_SIZE - shrink : REST_SIZE) - size) * 0.12;
    wander = 0.95 * wander + 0.004 * (random() - 0.5) * 2;
    trace.push({ t: i / RATE, ratio: size + wander });
  }
  return trace;
}

// The demo's own yes/no model, learned from drawn practice answers.
const demoModel = (() => {
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const labels = Array.from({ length: 40 }, (_, i) => i % 2);
  return fitModel(labels.map(yes => makeFeatures(drawnTrace(yes, random), 0, SHAPE)), labels);
})();

class DemoEye {
  constructor(screen, voice) { Object.assign(this, { screen, voice }); this.misreads = 0; this.turn = 0; }

  ask(text, fact) {
    const truth = fact(Number($("thought").value));
    const turn = ++this.turn;
    $("heard-lead").textContent = "You hear";
    $("heard").textContent = text;
    $("eye-note").textContent = truth === null ? "For your thought, either answer is fine." : `For your thought, the answer is ${truth ? "yes" : "no"}.`;
    this.fact = fact;
    this.lastTrace = [];
    this.screen.drawTrace([], -2, 5, "Waiting");
    this.setPupil(REST_SIZE);
    $("scene").setAttribute("class", "far");
    this.enable(true);
    const spoken = $("sound").checked ? this.voice.say(text) : Promise.resolve();
    return new Promise(done => {
      this.finish = done;
      if (this.auto) this.playAlong(turn, spoken);
    });
  }

  async playAlong(turn, spoken) {
    this.enable(false);
    await Promise.all([spoken, wait(0.7)]);
    if (this.auto && turn === this.turn && !this.busy) this.answer(this.fact(Number($("thought").value)));
  }

  async answer(near) {
    if (this.busy || !this.finish) return;
    this.busy = true;
    this.enable(false);
    this.voice.hush();
    const turn = this.turn, flip = $("misread").checked && turn === 3;
    const real = drawnTrace(near), measured = flip ? drawnTrace(!near) : real;
    $("eye-note").textContent = near ? "You look at the near dot." : "You keep looking at the wall.";
    $("scene").setAttribute("class", near ? "near" : "far");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, began = performance.now();
    for (let share = calm ? 1 : 0; ; share = Math.min(1, (performance.now() - began) / 1300)) {
      const upTo = Math.max(1, Math.round(share * real.length));
      this.setPupil(real[upTo - 1].ratio);
      this.screen.drawTrace(measured.slice(0, upTo), -2, 5, "Reading");
      if (share === 1) break;
      await new Promise(requestAnimationFrame);
      if (turn !== this.turn) { this.busy = false; return; }
    }
    const answer = predict(makeFeatures(measured, 0, demoModel), demoModel);
    this.lastTrace = measured;
    this.redraw(answer.label === "unsure" ? "Unsure" : answer.label === "yes" ? "Yes" : "No");
    if (flip) this.misreads++;
    $("eye-note").textContent = flip ? "The camera misread that one." : near ? "Your pupil shrank." : "Your pupil stayed wide.";
    await wait(flip ? 1.5 : 0.8);
    this.busy = false;
    if (turn !== this.turn) return;
    const finish = this.finish;
    this.finish = null;
    finish(answer);
  }

  redraw(reading = "Unsure") { this.screen.drawTrace(this.lastTrace, -2, 5, reading); }
  explain() { return "The change was too small to call."; }
  breather() { return wait(1.6); }
  needsHelp() { return wait(1); }
  setPupil(ratio) { $("drawn-pupil").setAttribute("r", (114 * ratio).toFixed(1)); }
  enable(on) {
    const at = document.activeElement;
    if (at === $("near") || at === $("far")) this.at = at;
    $("near").disabled = $("far").disabled = !on;
    if (on && this.at && document.activeElement === document.body) this.at.focus({ preventScroll: true });
  }
  cancel() { this.turn++; if (this.finish) this.finish({ label: "unsure" }); this.finish = null; this.enable(false); }
}
