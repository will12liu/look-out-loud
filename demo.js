// The demo: you answer for a drawn eye. Its pupil and its movements are made up,
// but the numbers they give go through the same yes/no code as a real eye.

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

// The same for looking up or down. Here ratio is how far the eye moved, up is positive.
function drawnLook(up, random = Math.random) {
  const trace = [], far = (up ? 0.6 : -0.7) * (0.8 + 0.4 * random());
  let place = 0;
  for (let i = -2 * RATE; i < GAZE.answer_seconds * RATE; i++) {
    place += ((i > RATE * 0.3 ? far : 0) - place) * 0.45;
    trace.push({ t: i / RATE, ratio: place + 0.03 * (random() - 0.5) });
  }
  return trace;
}

// The words on the demo page for each way of answering.
const DEMO_WORDS = {
  pupil: {
    title: "You can't speak or move. Answer with your pupil.",
    about: "For people who can't blink or move their eyes reliably, but can still change focus. Pick a thought, then answer the phone's yes or no questions. It reads the size of the pupil, not where you look.",
    yes: ["Look at the near dot", "Yes, the pupil shrinks"], no: ["Keep looking at the wall", "No, the pupil stays wide"],
    doing: ["You look at the near dot.", "You keep looking at the wall."], did: ["Your pupil shrank.", "Your pupil stayed wide."],
    eye: "Your eye. The pupil shrinks when you look at the near dot.", time: "12",
  },
  gaze: {
    title: "You can't speak or move. Answer with your eyes.",
    about: "For people who can still look up and down. Many people with locked-in syndrome can. Pick a thought, then answer the phone's yes or no questions. Looking straight ahead counts as no answer.",
    yes: ["Look up", "Yes"], no: ["Look down", "No"],
    doing: ["You look up.", "You look down."], did: ["Your eye went up.", "Your eye went down."],
    eye: "Your eye. It looks up for yes and down for no.", time: "9",
  },
};

// The demo's own yes/no model, learned from drawn practice answers.
const demoModel = (() => {
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const labels = Array.from({ length: 40 }, (_, i) => i % 2);
  return fitModel(labels.map(yes => makeFeatures(drawnTrace(yes, random), 0, SHAPE)), labels);
})();

class DemoEye {
  constructor(screen, voice, signal = "pupil") { Object.assign(this, { screen, voice, signal }); this.words = DEMO_WORDS[signal]; screen.signal = signal; this.end = SIGNALS[signal].seconds; this.setGaze(0); this.misreads = 0; this.turn = 0; }

  ask(text, fact) {
    const truth = fact(Number($("thought").value));
    const turn = ++this.turn;
    $("heard-lead").textContent = "You hear";
    $("heard").textContent = text;
    $("eye-note").textContent = truth === null ? "For your thought, either answer is fine." : `For your thought, the answer is ${truth ? "yes" : "no"}.`;
    this.fact = fact;
    this.lastTrace = [];
    this.screen.drawTrace([], -2, this.end, "Waiting");
    this.setPupil(REST_SIZE);
    this.setGaze(0);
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
    const gaze = this.signal === "gaze", draw = gaze ? drawnLook : drawnTrace;
    const real = draw(near), measured = flip ? draw(!near) : real;
    $("eye-note").textContent = this.words.doing[near ? 0 : 1];
    $("scene").setAttribute("class", near ? "near" : "far");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, began = performance.now();
    for (let share = calm ? 1 : 0; ; share = Math.min(1, (performance.now() - began) / 1300)) {
      const upTo = Math.max(1, Math.round(share * real.length));
      if (gaze) this.setGaze(real[upTo - 1].ratio); else this.setPupil(real[upTo - 1].ratio);
      this.screen.drawTrace(measured.slice(0, upTo), -2, this.end, "Reading");
      if (share === 1) break;
      await new Promise(requestAnimationFrame);
      if (turn !== this.turn) { this.busy = false; return; }
    }
    const answer = gaze ? readGaze(gazeMoves(measured.map(p => ({ t: p.t, up: p.ratio })), 0), { up: GAZE.CLEAR, down: -GAZE.CLEAR }) : predict(makeFeatures(measured, 0, demoModel), demoModel);
    this.lastTrace = measured;
    this.redraw(answer.label === "unsure" ? "Unsure" : answer.label === "yes" ? "Yes" : "No");
    if (flip) this.misreads++;
    $("eye-note").textContent = flip ? "The camera misread that one." : this.words.did[near ? 0 : 1];
    await wait(flip ? 1.5 : 0.8);
    this.busy = false;
    if (turn !== this.turn) return;
    const finish = this.finish;
    this.finish = null;
    finish(answer);
  }

  redraw(reading = "Unsure") { this.screen.drawTrace(this.lastTrace, -2, this.end, reading); }
  explain() { return "The change was too small to call."; }
  breather() { return wait(1.6); }
  needsHelp() { return wait(1); }
  setPupil(ratio) { $("drawn-pupil").setAttribute("r", (114 * ratio).toFixed(1)); }
  // The iris moves, and the upper lid follows it.
  setGaze(up) {
    $("drawn-iris").setAttribute("transform", `translate(322 ${(146 - 75 * up).toFixed(1)})`);
    $("drawn-eye").style.setProperty("--lid", `${(up < 0 ? -62 * up : -8 * up).toFixed(1)}px`);
  }
  enable(on) {
    const at = document.activeElement;
    if (at === $("near") || at === $("far")) this.at = at;
    $("near").disabled = $("far").disabled = !on;
    if (on && this.at && document.activeElement === document.body) this.at.focus({ preventScroll: true });
  }
  cancel() { this.turn++; if (this.finish) this.finish({ label: "unsure" }); this.finish = null; this.enable(false); }
}
