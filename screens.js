// Draws the caregiver's screen. Each function returns the HTML for one screen.
// Buttons carry data-do="name", and the screen's owner decides what they do.

const safe = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const percent = chance => Math.round(chance * 100);
const buttons = (...list) => `<div class="buttons">${list.map(([name, text, main]) => `<button data-do="${name}"${main ? ' class="main"' : ""}>${text}</button>`).join("")}</div>`;
const statusLine = (left, right = "") => `<div class="status"><span>${safe(left)}</span><span>${safe(right)}</span></div>`;
const ask = (small, big) => `<div class="ask"><p>${safe(small)}</p><div class="big">${safe(big)}</div></div>`;
const graph = `<div><svg class="graph" viewBox="0 0 290 84" role="img" aria-label="Pupil size over time"><path d="M0 42H290" stroke="currentColor" stroke-dasharray="3 5" opacity=".5"/><path data-line fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="under"><span data-size></span><strong data-read></strong></div></div>`;
const alarm = v => v.alarm ? `<p class="alarm" role="alert">${safe(v.alarm)} Check them now. Don't wait for the app.</p>` : "";
const speaker = `<svg viewBox="0 0 48 48" aria-hidden="true" width="56"><path d="M6 18v12h8l12 9V9L14 18Z" fill="currentColor"/><path d="M32 17q6 7 0 14M37 11q12 13 0 26" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`;

const SCREENS = {
  question: v => ["", statusLine("Asking", `Question ${v.number}`) + alarm(v) + ask(v.again ? "Asking again, to be sure" : "Asking out loud", v.text) + graph +
    `<div class="list"><b>Guesses so far. They haven't said any of these.</b>${v.top.map(s => `<div><span><span>${safe(s.say)}</span><span>${percent(s.chance)}%</span></span><span class="bar"><i style="width:${percent(s.chance)}%"></i></span></div>`).join("")}</div>` +
    (v.live ? buttons(["pause", "Pause"]) : "")],

  check: v => ["blue", statusLine("Final check", `Question ${v.number}`) + alarm(v) + ask(["Asking before it speaks", "Asking the opposite, to be sure", "Asking one last time"][v.step], v.text) + graph +
    `${v.step ? `<p>About to say: <b>${safe(v.sentence)}</b></p>` : ""}<div class="dots push">${[0, 1, 2].map(i => `<i${i < v.step ? ' class="done"' : ""}></i>`).join("")}</div><p>It speaks only after a yes, a no to "Did I get it wrong?", and another yes. It can still be wrong.</p>` +
    (v.live ? buttons(["pause", "Pause"]) : "")],

  unsure: v => ["yellow", statusLine("Answer not counted", `Question ${v.number}`) + alarm(v) + ask("Asking again", "I couldn't tell.") + (v.live ? "" : graph) +
    `<p>${safe(v.why)} The list of sentences hasn't changed.</p>` + (v.live ? `<div class="push"></div>` + buttons(["pause", "Pause"]) : "")],

  spoken: v => ["yellow", statusLine("Spoken") + alarm(v) + `<div class="fill">${speaker}<div class="huge">${safe(v.text)}</div><p data-silent role="alert"></p><p>Found in ${v.answers} answers${v.misreads ? `, even with ${v.misreads} misread` : ""}. This can be wrong, so check with them. If it's urgent, help first.</p></div>` +
    buttons(["again", "Say it again"], ["restart", "Next sentence", true])],

  notFound: v => ["yellow", statusLine("No sentence found") + alarm(v) + `<div class="fill"><div class="huge">I couldn't find it.</div><p>What they want to say may not be in the list, or too many answers were misread. Nothing was spoken for them. Ask them another way, such as reading out the alphabet, or let them rest.</p></div>` +
    buttons(["restart", "Try again", true])],

  paused: v => ["", statusLine("Paused") + `<div class="fill"><div class="huge">Paused</div><p>${safe(v.why || "Let them rest. The answers so far are kept.")}</p></div>` + `<button class="line" data-do="restart" style="color:inherit;border-color:currentColor">Start over from question 1</button>` +
    buttons(["aim", "Check the camera"], ["resume", "Continue", true])],

  intro: v => ["", statusLine("Set up", "1 of 3") + `<div class="big">Before you start</div>
    <label class="alone"><input type="checkbox" data-alone${v.alone ? " checked" : ""}> I'm alone. Tell me out loud what to do. Three beeps mean: look at the screen.</label><ol class="steps">
      <li>Put the phone on a stand, 35 cm (14 inches) from one eye. Point the back camera at that eye. Keep the phone just below eye level, so they can see the wall over it.</li>
      <li>Tape a small dot to a stick. Fix it 15 cm (6 inches) from that eye, just above the camera's view.</li>
      <li>Pick a spot on the far wall. They should see it just above the dot.</li>
      <li>Put one lamp to the side. Turn the volume up and silent mode off.</li>
      <li>Tell them: <b>wait for the high tone. Then look at the dot for yes, or keep looking at the wall for no, until the low tone.</b></li>
      <li>Tell them it will offer to stop every 10 questions.</li></ol>
    <p>No pictures are saved or sent anywhere. This is a student prototype, not a medical device. Don't use it for medical decisions.</p>
    <p data-problem role="alert"></p><div class="push"></div>` + buttons(["demo", "Back to demo"], ["camera", "Start camera", true])],

  aim: v => ["", statusLine("Set up", "2 of 3") + `<div class="big">Put their eye in the middle</div>${v.note ? `<p>${safe(v.note)}</p>` : ""}<div class="checks" data-checks role="status"></div><canvas class="view" data-view width="400" height="400" role="img" aria-label="Camera view of the eye"></canvas><p class="tiny" data-facts></p><div class="push"></div>` +
    buttons(...(v.learned ? [["learn", "Practice again"], ["resume", "Continue", true]] : [["learn", "Start practice", true]]))],

  practice: v => ["", statusLine("Set up", "3 of 3") + ask("Saying out loud", v.text) + graph +
    `<p>Practice ${v.done + 1} of ${v.of}</p><div class="dots">${Array.from({ length: v.of }, (_, i) => `<i${i < v.done ? ' class="done"' : ""}></i>`).join("")}</div>
    <p>Every eye is different, so the app learns this one before it asks anything.</p><div class="push"></div>` + buttons(["aim", "Stop"])],

  learned: v => v.works
    ? ["blue", statusLine("Practice done") + `<div class="fill"><div class="huge">It can read this eye, but not perfectly.</div><p>It could tell near from far in ${v.right} of ${v.of} practice answers, before learning anything about this person. A near look shrank the pupil by ${percent(v.shrink)}%.</p></div>` + buttons(["save", "Save numbers"], ["begin", "Start asking", true])]
    : ["yellow", statusLine("Practice done") + `<div class="fill"><div class="huge">It can't read this eye yet.</div><p>The pupil did nearly the same thing for near and far looks. ${v.last ? "That was the third try, so it stops here. This method may not suit this person. If you found a problem with the setup, reload the page to start again." : "Check for glare on the pupil, make sure the dot is 15 cm away, and try again. It won't ask questions until this works."}</p></div>` + buttons(["save", "Save numbers"], v.last ? ["demo", "Back to demo"] : ["aim", "Try again", true])],
};

class Screen {
  // actions is an object: button name -> what it does.
  constructor(box, actions) {
    this.box = box;
    this.actions = actions;
    this.changed = -1000;
    box.addEventListener("click", event => {
      const button = event.target.closest("[data-do]");
      if (button && performance.now() - this.changed > 500 && this.actions[button.dataset.do]) this.actions[button.dataset.do]();
    });
  }
  show(name, values = {}) {
    const [color, html] = SCREENS[name](values);
    this.name = name;
    this.box.className = `screen ${color}`;
    // The same buttons stay in place, so a tap or the keyboard's place isn't lost between questions.
    const fresh = document.createElement("template"), old = this.box.querySelector(".buttons");
    fresh.innerHTML = html;
    const row = fresh.content.querySelector(".buttons");
    if (old && row && old.innerHTML === row.innerHTML) {
      row.remove();
      while (this.box.firstChild !== old) this.box.firstChild.remove();
      this.box.prepend(fresh.content);
    } else {
      this.box.innerHTML = html;
      if (old) this.changed = performance.now();      // a double tap must not press a button on the next screen
      if (this.box.id === "live-screen") {
        const start = this.box.querySelector(name === "spoken" || this.box.querySelector(".ask") ? "button" : ".big, .huge");
        if (start.tagName !== "BUTTON") { start.tabIndex = -1; start.setAttribute("role", "heading"); start.setAttribute("aria-level", "1"); }
        start.focus({ preventScroll: true });
      }
    }
    this.box.scrollTop = 0;
  }
  find(what) { return this.box.querySelector(`[data-${what}]`); }
  // trace is a list of {t, ratio}, and the graph shows from..to on its time axis.
  drawTrace(trace, from, to, reading = "") {
    const line = this.find("line");
    if (!line) return;
    const seen = trace.filter(p => p.ratio !== null).map(p => p.ratio);
    const center = seen.length ? middle(seen.slice(0, 30)) - 0.04 : 0.42;   // the resting size sits near the top
    let path = "", drawing = false;
    for (const p of trace) {
      if (p.ratio === null || p.t < from) { drawing = false; continue; }
      const x = 6 + (p.t - from) / (to - from) * 278, y = Math.min(80, Math.max(4, 42 - (p.ratio - center) * 380));
      path += `${drawing ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      drawing = true;
    }
    line.setAttribute("d", path);
    // The newest frame often has no reading yet, so take the last one of the past third of a second.
    const last = trace.slice(-5).filter(p => p.ratio !== null).pop();
    this.find("size").textContent = last ? `Pupil ${percent(last.ratio)}% of iris` : trace.length ? "Pupil not in view" : "";
    this.find("read").textContent = reading;
  }
}
