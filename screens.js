// Draws the caregiver's screen. Each function returns the HTML for one screen.
// Buttons carry data-do="name", and the screen's owner decides what they do.

const safe = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const percent = chance => Math.round(chance * 100);
const buttons = (...list) => `<div class="buttons">${list.map(([name, text, main]) => `<button data-do="${name}"${main ? ' class="main"' : ""}>${text}</button>`).join("")}</div>`;
const statusLine = (left, right = "") => `<div class="status"><span>${safe(left)}</span><span>${safe(right)}</span></div>`;
// Long questions get smaller letters, so they still fit on a small phone.
const ask = (small, big) => `<div class="ask">${small ? `<p>${safe(small)}</p>` : ""}<div class="big${big.length > 34 ? " long" : ""}">${safe(big)}</div></div>`;
const huge = text => `<div class="huge${text.length > 24 ? " long" : ""}">${safe(text)}</div>`;
const alarm = v => v.alarm ? `<p class="alarm" role="alert">${safe(v.alarm)} Check them now. Don't wait for the app.</p>` : "";
const speaker = `<svg viewBox="0 0 48 48" aria-hidden="true" width="56"><path d="M6 18v12h8l12 9V9L14 18Z" fill="currentColor"/><path d="M32 17q6 7 0 14M37 11q12 13 0 26" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`;
const dots = (done, of) => `<div class="dots">${Array.from({ length: of }, (_, i) => `<i${i < done ? ' class="done"' : ""}></i>`).join("")}</div>`;

// Whose turn it is, in big letters, and the pupil's size under it. The line in
// the graph is the tone: left of it is waiting, right of it is the answer.
const reading = `<div class="reading"><div class="turn" data-turn><strong data-read>Wait for the tone</strong></div>
  <svg class="graph" viewBox="0 0 290 84" preserveAspectRatio="none" role="img" aria-label="Pupil size over time"><path d="M85 0H290V84H85Z" fill="currentColor" opacity=".1"/><path d="M85 0V84" stroke="currentColor" stroke-width="2"/><path data-line fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
  <div class="under"><span data-size></span><span>smaller = yes</span></div></div>`;
// What the eye reports -> [the words on the screen, the color of the box]
const TURNS = {
  "": ["Wait for the tone", ""], "Looking far": ["Wait for the tone", ""], "Waiting": ["Their turn", ""],
  "Answer now": ["Answer now", "now"], "Reading": ["Reading the pupil", "now"],
  "Yes": ["Yes", "result"], "No": ["No", "result"], "Unsure": ["Not sure", "result"],
};

// The setup from the side. look is "near" or "far" to show one look only, or empty for the whole setup with distances.
const sideView = (look = "") => `<svg class="side ${look}" viewBox="${look ? "0 2 340 96" : "0 2 340 168"}" role="img" aria-label="From the side: one eye, a dot 15 cm away, the phone 35 cm away and a little lower, and a far wall behind them.">
  ${look ? "" : `<path class="sees" d="M190 86L46 64V82Z"/>`}
  <path class="to-far" d="M46 70L318 16"/><path class="to-near" d="M46 70L102 66"/>
  <path d="M8 70Q26 48 46 70Q26 92 8 70Z" fill="#fff" stroke="currentColor" stroke-width="3"/><circle cx="36" cy="70" r="7" class="pupil"/>
  <circle class="dot" cx="108" cy="65" r="6"/><text x="108" y="46" text-anchor="middle">dot</text>
  <path class="wall" d="M326 4V150"/><circle class="spot" cx="320" cy="16" r="6"/><text x="312" y="50" text-anchor="end">far wall</text>
  ${look ? "" : `<rect x="192" y="72" width="11" height="62" rx="4" fill="currentColor"/><rect x="187" y="80" width="6" height="12" rx="2" fill="currentColor"/><path d="M203 112L226 150M184 150H234M198 134V150" fill="none" stroke="currentColor" stroke-width="3"/>
  <text x="212" y="92">phone</text>
  <path class="far-away" d="M262 158L268 142M270 158L276 142"/><path class="size" d="M46 104V116M46 110H108M108 104V116M46 138V150M46 144H187M187 138V150"/><text x="77" y="130" text-anchor="middle">15 cm</text><text x="112" y="164" text-anchor="middle">35 cm</text>`}
</svg>`;

// The answers it needs before it may speak, with the ones it already has filled in.
const threeChecks = step => `<ol class="three">${["yes", "no", "yes"].map((want, i) => `<li class="${i < step ? "done" : i === step ? "current" : ""}">${i < step ? "✓ " : ""}${want}</li>`).join("")}</ol>`;
const pauseButton = v => v.live ? buttons(["pause", "Pause"]) : "";

const SCREENS = {
  question: v => ["", statusLine(`Question ${v.number}`, v.again ? "Asking again, to be sure" : "") + alarm(v) + ask("", v.text) + reading +
    `<div class="list"><b>Best guesses. Nothing is confirmed.</b>${v.top.slice(0, 3).map(s => `<div><span><span>${safe(s.say)}</span><span>${percent(s.chance)}%</span></span><span class="bar"><i style="width:${percent(s.chance)}%"></i></span></div>`).join("")}</div>` + pauseButton(v)],

  // The first check reads "Should I say: I'm cold. Yes, or no?" out loud. Here the sentence stands out instead.
  check: v => ["blue", statusLine(`Final check ${v.step + 1} of 3`, `Question ${v.number}`) + threeChecks(v.step) + alarm(v) +
    (v.step ? ask("", v.text) + `<p class="about">About to say: <b>${safe(v.sentence)}</b></p>` : ask("Should I say:", v.sentence)) + reading +
    `<p class="push">It speaks only after yes, no, yes. It can still be wrong.</p>` + pauseButton(v)],

  unsure: v => ["yellow", statusLine(`Question ${v.number}`, "Not counted") + alarm(v) + `<div class="fill">` + ask("", "I couldn't tell.") +
    `<p class="say">${safe(v.why)}</p><p class="say"><b>Asking again.</b></p></div>` + (v.live ? "" : reading) + pauseButton(v)],

  spoken: v => ["yellow", statusLine("Spoken out loud") + alarm(v) + `<div class="fill">${speaker}${huge(v.text)}<p data-silent role="alert"></p><p>Found in ${v.answers} answers${v.misreads ? `, even with ${v.misreads} misread` : ""}. It can be wrong, so check with them. If it's urgent, help first.</p></div>` +
    buttons(["again", "Say it again"], ["restart", "Next sentence", true])],

  notFound: v => ["yellow", statusLine("Nothing was spoken") + alarm(v) + `<div class="fill">${huge("I couldn't find it.")}<p class="say">It may not be in the list, or too many answers were misread. Ask another way, like reading out the alphabet, or let them rest.</p></div>` +
    buttons(["restart", "Try again", true])],

  paused: v => ["", `<div class="fill">${huge("Paused")}<p class="say">${safe(v.why || "Let them rest. The answers so far are kept.")}</p></div><button class="line" data-do="restart">Start over from question 1</button>` +
    buttons(["aim", "Check the camera"], ["resume", "Continue", true])],

  // On a computer, with the iPhone as its camera. The computer stands where the far wall would be.
  intro: v => v.computer ? ["", statusLine("Set up", "1 of 3") + `<div class="big">Set it up like this</div>
    <dl class="steps">
      <dt>iPhone</dt><dd>Lock it. Put it on a stand 25&nbsp;cm (10&nbsp;in) from one eye, back camera facing that eye. Just below your view of this screen is best. From far to the side it reads less well.</dd>
      <dt>This screen</dt><dd>At least 2&nbsp;m (6&nbsp;ft) away, straight ahead. Looking at it means no.</dd>
      <dt>Dot</dt><dd>On a stick, 15&nbsp;cm (6&nbsp;in) from the eye, in line with this screen but not covering the words. Looking at it means yes.</dd>
      <dt>Lamp</dt><dd>One, to the side. Keep the light steady.</dd>
      <dt>Sound</dt><dd>Turn this computer's volume up.</dd></dl>
    <label class="alone"><input type="checkbox" data-alone${v.alone ? " checked" : ""}><span><b>Start practice by itself</b>, and tell me out loud how to aim.</span></label>
    <p class="tiny">No pictures are saved or sent. This is a student prototype, not a medical device. Don't use it for medical decisions.</p>
    <p data-problem role="alert"></p>` + buttons(["demo", "Back to demo"], ["camera", "Start camera", true])] :
  ["", statusLine("Set up", "1 of 3") + `<div class="big">Set it up like this</div>${sideView()}
    <label class="alone"><input type="checkbox" data-alone${v.alone ? " checked" : ""}><span><b>I'm alone.</b> Tell me out loud what to do. Three beeps mean: look at the screen.</span></label>
    <dl class="steps">
      <dt>Phone</dt><dd>On a stand, back camera facing one eye, 35&nbsp;cm (14&nbsp;in) away. A little below eye level.</dd>
      <dt>Dot</dt><dd>On a stick from the side, 15&nbsp;cm (6&nbsp;in) from the eye. Just above the camera's view.</dd>
      <dt>Wall</dt><dd>Pick a spot they see just above the dot.</dd>
      <dt>Lamp</dt><dd>One, to the side. Keep the light steady.</dd>
      <dt>Sound</dt><dd>Volume up, silent mode off.</dd></dl>
    <p class="tell">Tell them: <b>After the high tone, look at the dot for yes, or keep looking at the wall for no. Stop at the low tone.</b> It will offer to stop every 10 questions.</p>
    <p class="tiny">No pictures are saved or sent. This is a student prototype, not a medical device. Don't use it for medical decisions.</p>
    <p data-problem role="alert"></p>` + buttons(["demo", "Back to demo"], ["camera", "Start camera", true])],

  aim: v => ["", statusLine("Set up", "2 of 3") + `<div class="big">Put their eye in the middle</div>${v.note ? `<p class="alarm">${safe(v.note)}</p>` : ""}<div class="target"><canvas class="view" data-view width="400" height="400" role="img" aria-label="Camera view of the eye"></canvas></div><div class="checks" data-checks role="status"></div><p class="tiny" data-facts></p>
    <div class="cameras" hidden><label>Camera <select id="cameras" data-cameras></select></label><p data-no-iphone hidden>Your iPhone isn't in the list. Lock it, keep it near this computer with Wi-Fi and Bluetooth on, or plug it in. Then <button class="line" data-do="cameras">look again</button></p></div><div class="push"></div>` +
    buttons(...(v.learned ? [["learn", "Practice again"], ["resume", "Continue", true]] : [["learn", "Start practice", true]]))],

  practice: v => ["", statusLine(`Practice ${Math.min(v.done + 1, v.of)} of ${v.of}`, "Set up, 3 of 3") + dots(v.done, v.of) + ask("", v.text) +
    (/dot|wall/.test(v.text) ? sideView(v.text.includes("dot") ? "near" : "far") : "") + reading +
    `<p class="push">It learns this eye before it asks anything.</p>` + buttons(["aim", "Stop"])],

  learned: v => v.works
    ? ["blue", statusLine("Practice done") + `<div class="fill">${huge("It can read this eye, but not perfectly.")}${dots(v.right, v.of)}<p class="say"><b>${v.right} of ${v.of}</b> practice answers read right, before learning anything about this person. A near look shrank the pupil by <b>${percent(v.shrink)}%</b>.</p></div>` + buttons(["save", "Save numbers"], ["begin", "Start asking", true])]
    : ["yellow", statusLine("Practice done") + `<div class="fill">${huge("It can't read this eye yet.")}<p class="say">The pupil did nearly the same thing for near and far looks. ${v.last ? "That was the third try, so it stops here. This method may not suit this person. If you fixed something in the setup, reload the page to start again." : "Check for glare on the pupil, and that the dot is 15 cm away. It won't ask questions until this works."}</p></div>` + buttons(["save", "Save numbers"], v.last ? ["demo", "Back to demo"] : ["aim", "Try again", true])],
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
    if (this.onShow) this.onShow(name, values);        // the demo page redraws its list of sentences
  }
  find(what) { return this.box.querySelector(`[data-${what}]`); }
  // trace is a list of {t, ratio}, and the graph shows from..to on its time axis.
  drawTrace(trace, from, to, phase = "") {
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
    const [words, color] = TURNS[phase] || [phase, ""];
    this.find("read").textContent = words;
    this.find("turn").className = `turn ${color}`;
  }
}
