// Draws the caregiver's screen. Each function returns the HTML for one screen.
// Buttons carry data-do="name", and the screen's owner decides what they do.

const safe = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const percent = chance => Math.round(chance * 100);
const buttons = (...list) => `<div class="buttons">${list.map(([name, text, main]) => `<button data-do="${name}"${main ? ' class="main"' : ""}>${text}</button>`).join("")}</div>`;
const statusLine = (left, right = "") => `<div class="status"><span>${safe(left)}</span><span>${safe(right)}</span></div>`;
const ask = (small, big) => `<div class="ask"><p>${safe(small)}</p><div class="big">${safe(big)}</div></div>`;
const graph = `<div><svg class="graph" viewBox="0 0 290 84" role="img" aria-label="The answer signal over time"><path d="M0 42H290" stroke="currentColor" stroke-dasharray="3 5" opacity=".5"/><path data-line fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="under"><span data-size></span><strong data-read></strong></div></div>`;
const alarm = v => v.alarm ? `<p class="alarm" role="alert">They may be having trouble breathing. Check them now.</p>` : "";
const speaker = `<svg viewBox="0 0 48 48" aria-hidden="true" width="56"><path d="M6 18v12h8l12 9V9L14 18Z" fill="currentColor"/><path d="M32 17q6 7 0 14M37 11q12 13 0 26" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>`;

const NEAR_STEPS = `<li class="near-only">Tape a small dot to a stick. Fix it 15 cm (6 inches) from that eye, just above the camera's view.</li>
      <li class="near-only">Pick a spot on the far wall. They should see it just above the dot.</li>`;
// Ways of answering that failed three times can't be picked. v.over lists them.
const used = (v, value) => (v.over || []).includes(value) || (value === "auto" && TRY_FIRST.every(s => (v.over || []).includes(s)));
const choice = v => [v.choice, "pupil", "auto", "gaze", "blink"].find(c => c && !used(v, c));
const how = v => v.live && v.how ? `<p class="how">${safe(v.how)}</p>` : "";
const failed = (v, title, why, retry) => ["yellow", statusLine("Practice done") + `<div class="fill"><div class="huge">${title}</div><p>${why} ${v.last ? "That was the third try. Another way of answering may suit them better." : retry}</p></div>` + buttons(["save", "Save numbers"], v.last ? ["other", "Try another way", true] : ["aim", "Try again", true])];

const SCREENS = {
  question: v => ["", statusLine("Asking", `Question ${v.number}`) + alarm(v) + ask("Asking out loud", v.text) + how(v) + graph +
    `<div class="list"><b>Most likely sentences</b>${v.top.map(s => `<div><span><span>${safe(s.say)}</span><span>${percent(s.chance)}%</span></span><span class="bar"><i style="width:${percent(s.chance)}%"></i></span></div>`).join("")}</div>` +
    (v.live ? buttons(["pause", "Pause"]) : "")],

  check: v => ["blue", statusLine("Final check", `Question ${v.number}`) + alarm(v) + ask(["Asking before it speaks", "Asking the opposite, to be sure", "Asking one last time"][v.step], v.text) + how(v) + graph +
    `${v.step ? `<p>About to say: <b>${safe(v.sentence)}</b></p>` : ""}<div class="dots push">${[0, 1, 2].map(i => `<i${i < v.step ? ' class="done"' : ""}></i>`).join("")}</div><p>It speaks only after a yes, a no to a different one, and another yes. A camera stuck on one answer can't pass.</p>` +
    (v.live ? buttons(["pause", "Pause"]) : "")],

  unsure: v => ["yellow", statusLine("Answer not counted", `Question ${v.number}`) + ask("Asking again", "I couldn't tell.") + (v.live ? "" : graph) +
    `<p>${safe(v.why)} The list of sentences hasn't changed.</p>` + (v.live ? `<div class="push"></div>` + buttons(["pause", "Pause"]) : "")],

  spoken: v => ["yellow", statusLine("Spoken") + `<div class="fill">${speaker}<div class="huge">${safe(v.text)}</div><p data-silent role="alert"></p><p>Found in ${v.answers} answers${v.misreads ? `, even with ${v.misreads} misread` : ""}.</p></div>` +
    buttons(["again", "Say it again"], ["restart", "Next sentence", true])],

  notFound: v => ["yellow", statusLine("No sentence found") + `<div class="fill"><div class="huge">I couldn't find it.</div><p>What they want to say may not be in the list, or too many answers were misread. Nothing was spoken for them.</p></div>` +
    buttons(["restart", "Try again", true])],

  paused: v => ["", statusLine("Paused") + `<div class="fill"><div class="huge">Paused</div><p>${safe(v.why || "Let them rest. The answers so far are kept.")}</p></div>` + `<button class="line" data-do="restart" style="color:inherit;border-color:currentColor">Start over from question 1</button>` +
    buttons(["aim", "Check the camera"], ["resume", "Continue", true])],

  intro: v => ["", statusLine("Set up", "1 of 3") + `<div class="big">Before you start</div>
    <label class="alone"><input type="checkbox" data-alone${v.alone ? " checked" : ""}> I'm alone. Tell me out loud what to do. Three beeps mean: look at the screen.</label>
    <fieldset><legend>How will they answer?</legend>${[
      ["auto", "Find out for me. It tries looking up and down, then closing the eyes"],
      ["gaze", "Look up for yes, down for no"],
      ["blink", "Close the eyes for one second"],
      ["pupil", "Look near or far. For someone who can't move their eyes or lids"],
    ].map(([value, text]) => `<label class="alone"><input type="radio" name="signal" value="${value}"${value === choice(v) ? " checked" : ""}${used(v, value) ? " disabled" : ""}> ${text}${used(v, value) ? ". Didn't work in 3 tries" : ""}</label>`).join("")}</fieldset>
    <ol class="steps">
      <li>Put the phone on a stand, 35 cm (14 inches) from one eye. Point the back camera at that eye. Keep the phone just below eye level<span class="near-only">, so they can see the wall over it</span>.</li>
      ${NEAR_STEPS}
      <li class="open-only">Keep the phone upright and level with their face. Keep their head from moving.</li>
      <li>Put one lamp to the side. Turn the volume up and silent mode off.</li>
      <li class="near-only">Tell them: <b>wait for the high tone. Then look at the dot for yes, or keep looking at the wall for no, until the low tone.</b></li>
      <li class="open-only gaze-only">Tell them: <b>look straight ahead and wait for the high tone. Then look up for yes, or down for no, and stay there until the low tone.</b></li>
      <li class="open-only blink-only">Tell them: <b>the phone says yes, then no. Close your eyes for one second at the one you mean.</b></li>
      <li>Tell them it will offer to stop every 10 questions.</li></ol>
    <p>No pictures are saved or sent anywhere. This is a student prototype, not a medical device. Don't use it for medical decisions.</p>
    <p data-problem role="alert"></p><div class="push"></div>` + buttons(["demo", "Back to demo"], ...(choice(v) ? [["camera", "Start camera", true]] : []))],

  aim: v => ["", statusLine("Set up", "2 of 3") + `<div class="big">Put their eye in the middle</div>${v.note ? `<p>${safe(v.note)}</p>` : ""}${v.turned ? "<p>If the phone was moved or turned, tap Practice again. Upside down, it would swap yes and no.</p>" : ""}<div class="checks" data-checks role="status"></div><canvas class="view" data-view width="400" height="400" role="img" aria-label="Camera view of the eye"></canvas><p class="tiny" data-facts></p><div class="push"></div>` +
    buttons(...(v.learned ? [["learn", "Practice again"], ["resume", "Continue", true]] : [["learn", "Start practice", true]]))],

  practice: v => ["", statusLine("Set up", "3 of 3") + ask("Saying out loud", v.text) + graph +
    `<p>Practice ${v.done + 1} of ${v.of}</p><div class="dots">${Array.from({ length: v.of }, (_, i) => `<i${i < v.done ? ' class="done"' : ""}></i>`).join("")}</div>
    ${v.how ? `<p class="how">${safe(v.how)}</p>` : ""}
    <p>Every eye is different, so the app checks that it can read this one before it asks anything.</p><div class="push"></div>` + buttons(["aim", "Stop"])],

  // Up and down. up and down are how far the eye usually went, in iris radiuses.
  learnedGaze: v => v.works
    ? ["blue", statusLine("Practice done") + `<div class="fill"><div class="huge">It can follow this eye.</div><p>It read ${v.right} of ${v.of} practice answers correctly. Looking anywhere in between counts as no answer.</p></div>` + buttons(["save", "Save numbers"], ["begin", "Start asking", true])]
    : failed(v, "It can't follow this eye yet.", v.flipped ? "Up and down came out swapped. Is the phone upside down?" : v.up < GAZE.CLEAR ? "Looking up didn't move the eye far enough." : v.down > -GAZE.CLEAR ? "Looking down didn't move the eye far enough." : "Some answers were unclear or went the wrong way.", "Is the phone sideways? Turn it so the eye looks level on the screen. Check that they keep looking until the low tone. It won't ask questions until this works."),

  learnedBlink: v => v.works
    ? ["blue", statusLine("Practice done") + `<div class="fill"><div class="huge">It can see this eye close.</div><p>It read ${v.right} of ${v.of} practice answers correctly. Normal blinks don't count, and not closing the eye counts as no answer.</p></div>` + buttons(["save", "Save numbers"], ["begin", "Start asking", true])]
    : failed(v, "It can't read this eye closing yet.", v.backwards ? "Some answers came at the wrong word." : "Some closings were too short, too long or too late.", "They should close gently right after the word, count to one, and open again. It won't ask questions until this works."),

  // After trying the other two.
  tryNear: v => ["yellow", statusLine("Practice done") + `<div class="fill"><div class="huge">Try near and far next.</div><p>Looking up and down and closing the eyes didn't work well enough. The pupil also shrinks when someone looks at something near. That needs a dot and a wall:</p><ol class="steps">${NEAR_STEPS}</ol></div>` + buttons(v.last ? ["demo", "Back to demo"] : ["aim", "Try those again"], ["near", "I've set it up", true])],

  learned: v => v.works
    ? ["blue", statusLine("Practice done") + `<div class="fill"><div class="huge">It can read this eye.</div><p>It could tell near from far in ${v.right} of ${v.of} practice answers, before learning anything about this person. A near look shrank the pupil by ${percent(v.shrink)}%.</p></div>` + buttons(["save", "Save numbers"], ["begin", "Start asking", true])]
    : ["yellow", statusLine("Practice done") + `<div class="fill"><div class="huge">It can't read this eye yet.</div><p>The pupil did nearly the same thing for near and far looks. ${v.last ? "That was the third try, so it stops here. This way may not suit this person. If you found a problem with the setup, reload the page to start again." : "Check for glare on the pupil, make sure the dot is 15 cm away, and try again. It won't ask questions until this works."}</p></div>` + buttons(["save", "Save numbers"], v.last ? ["other", "Try another way", true] : ["aim", "Try again", true])],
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
    const [color, html] = SCREENS[name]({ how: SIGNALS[this.signal || "pupil"].how, ...values });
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
    // Up/down is measured from the resting place, and an eye is open (1) or closed (0).
    // The size of a pupil is compared with its resting size, which sits near the top.
    const [center, scale] = this.signal === "gaze" ? [0, 32] : this.signal === "blink" ? [0.5, 44] : [seen.length ? middle(seen.slice(0, 30)) - 0.04 : 0.42, 380];
    let path = "", drawing = false;
    for (const p of trace) {
      if (p.ratio === null || p.t < from) { drawing = false; continue; }
      const x = 6 + (p.t - from) / (to - from) * 278, y = Math.min(80, Math.max(4, 42 - (p.ratio - center) * scale));
      path += `${drawing ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      drawing = true;
    }
    line.setAttribute("d", path);
    // The newest frame often has no reading yet, so take the last one of the past third of a second.
    const last = trace.slice(-5).filter(p => p.ratio !== null).pop();
    const read = { gaze: v => v > GAZE.CLEAR ? "Eye up" : v < -GAZE.CLEAR ? "Eye down" : "Eye in the middle", blink: v => v ? "Eye open" : "Eye closed" }[this.signal] || (v => `Pupil ${percent(v)}% of iris`);
    this.find("size").textContent = last ? read(last.ratio) : trace.length ? `${this.signal === "gaze" || this.signal === "blink" ? "Eye" : "Pupil"} not in view` : "";
    this.find("read").textContent = reading;
  }
}
