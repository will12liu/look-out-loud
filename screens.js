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
// On a computer the person answering sees the screen, so a hot air balloon shows when to answer: it takes
// off, floats up for as long as the answer lasts, and comes down again. It is big, so it can be made out
// while looking at the dot, and it never changes size or color, so the screen's brightness stays the same.
const balloon = `<div class="scene" aria-hidden="true"><svg class="road" viewBox="0 0 400 700" preserveAspectRatio="none"><path d="M0 610H400V700H0Z" fill="#6b4a35"/><path d="M196 610H204L290 700H110Z" fill="#8a6a55"/></svg>
  <svg class="balloon" data-balloon viewBox="0 0 200 260"><path d="M100 4C44 4 8 46 8 98C8 146 52 176 78 206H122C148 176 192 146 192 98C192 46 156 4 100 4Z" fill="#ffc83d"/><path d="M100 4C74 4 62 46 62 98C62 146 82 176 90 206H110C118 176 138 146 138 98C138 46 126 4 100 4Z" fill="#a9c8ff"/><path d="M82 208L86 230M118 208L114 230" stroke="#fff" stroke-width="3"/><rect x="82" y="229" width="36" height="27" rx="5" fill="#fff"/></svg></div>
  <div class="turn" data-turn role="status"><strong data-read>Look at the balloon</strong></div><p class="how"><b>Yes:</b> look at the pen tip. <b>No:</b> keep looking at the balloon.</p><p class="lost" data-size></p>`;
// While practicing, the words above already say which answer it wants.
const balloonOnly = balloon.replace(/<p class="how">.*?<\/p>/, "");
// The setup on a computer, from the side.
const macView = `<svg class="mac" viewBox="0 0 860 150" role="img" aria-label="From the side: your eye, a pen tip 15 cm away, the iPhone 25 cm away and a little lower, and this screen 2 m away.">
  <path class="to-far" d="M66 52L770 44"/><path class="to-near" d="M66 52L196 56"/>
  <path d="M10 52Q36 22 66 52Q36 82 10 52Z" fill="#fff"/><circle cx="52" cy="52" r="10" class="pupil"/>
  <path d="M204 57L222 62L238 112L226 116L210 66Z" class="dot"/><text x="236" y="40" text-anchor="middle">pen tip: yes</text>
  <rect x="318" y="66" width="13" height="58" rx="4" fill="currentColor"/><rect x="311" y="72" width="8" height="14" rx="2" fill="currentColor"/><text x="342" y="100">iPhone, a little lower</text>
  <rect x="770" y="6" width="12" height="92" rx="4" fill="currentColor"/><path d="M776 98V122M740 122H806" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><text x="756" y="28" text-anchor="end">balloon on this screen: no</text>
  <path class="size" d="M66 128V140M66 134H204M204 128V140"/><text x="135" y="122" text-anchor="middle">15 cm</text><text x="324" y="146" text-anchor="middle">25 cm</text><text x="640" y="122" text-anchor="middle">2 m (6 ft)</text>
</svg>`;
// Which way to answer on a computer: the two circles on the screen, or near and far looks with a pen.
// Asks for the size of the whole screen, because a tab that opens in the background has no size yet.
const COMPUTER = matchMedia("(pointer: fine)").matches && screen.width >= 900;
const ways = { circles: COMPUTER && localStorage.way !== "pen" };
const takeTurns = `<div class="ways"><div><svg viewBox="0 0 300 110" aria-hidden="true"><circle cx="55" cy="55" r="48" fill="#fff"/><path d="M116 55H150M140 45L150 55L140 65" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="220" cy="55" r="48" fill="#7a5136"/><circle cx="220" cy="55" r="13" fill="#120c09"/></svg><b>Bright</b><span>Your circle gets bright, and your pupil shrinks.</span></div>
  <div><svg viewBox="0 0 300 110" aria-hidden="true"><circle cx="55" cy="55" r="46" fill="#1a1a1a" stroke="#fff" stroke-width="3"/><path d="M116 55H150M140 45L150 55L140 65" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="220" cy="55" r="48" fill="#7a5136"/><circle cx="220" cy="55" r="25" fill="#120c09"/></svg><b>Dark</b><span>Your circle gets dark, and your pupil opens.</span></div></div>`;
// The same eye twice, with the pupil as big as it was before the look and during it.
const twoEyes = (before, after) => `<svg class="two" viewBox="0 0 520 150" aria-hidden="true">${[[90, before, "before"], [330, after, "during"]].map(([x, size, name]) => `<circle cx="${x}" cy="75" r="66" fill="#7a5136"/><circle cx="${x}" cy="75" r="${(66 * size).toFixed(1)}" fill="#120c09"/><text x="${x + 78}" y="82">${name}</text>`).join("")}</svg>`;
// Two pictures for the first page of the lesson: near is yes, far is no.
const nearFar = `<div class="ways"><div><svg viewBox="0 0 200 110" aria-hidden="true"><circle cx="50" cy="55" r="44" fill="#7a5136"/><circle cx="50" cy="55" r="13" fill="#120c09"/><path d="M118 40L136 47L176 98L160 106L122 56Z" fill="#ffc83d"/></svg><b>Yes</b><span>Look at the pen tip. It is close, so your pupil shrinks.</span></div>
  <div><svg viewBox="0 0 200 110" aria-hidden="true"><circle cx="50" cy="55" r="44" fill="#7a5136"/><circle cx="50" cy="55" r="23" fill="#120c09"/><path d="M150 10C126 10 112 28 112 48C112 68 130 80 140 92H160C170 80 188 68 188 48C188 28 174 10 150 10Z" fill="#ffc83d"/><rect x="142" y="95" width="16" height="12" rx="3" fill="#fff"/></svg><b>No</b><span>Keep looking at the balloon. It is far away, so your pupil stays wide.</span></div></div>`;
// Two circles that take turns being bright. LiveApp keeps their brightness up to date.
const twoCircles = `<div class="circles"><div data-circle="yes"><b>YES</b></div><div data-circle="no"><b>NO</b></div></div><p class="turn under" data-turn role="status"><strong data-read></strong> <span class="lost" data-size></span></p>`;
const answerView = v => !v.live || !COMPUTER ? reading : ways.circles ? twoCircles : balloon;
// The setup with only the screen, from the side.
const closeView = `<svg class="mac" viewBox="0 0 860 190" role="img" aria-label="From the side: your eye, about 30 cm from an iPhone that leans on its side against the bottom of this screen.">
  <path class="to-far" d="M206 62L598 50"/><path d="M150 62Q176 32 206 62Q176 92 150 62Z" fill="#fff"/><circle cx="192" cy="62" r="10" class="pupil"/>
  <path d="M640 6L606 156H470" fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="M598 92L578 150" stroke="#ffc83d" stroke-width="14" stroke-linecap="round"/>
  <text x="455" y="182" text-anchor="end">iPhone on its side, leaning on the screen</text><text x="664" y="60">this screen</text>
  <path class="size" d="M206 100V112M206 106H574M574 100V112"/><text x="330" y="134" text-anchor="middle">about 30 cm, one ruler</text></svg>`;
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
  // ---- The lesson before practice, on a computer. It moves on by itself, for people who can't press anything. ----
  lesson: v => ["", statusLine("How to answer", "Nothing counts yet") + `<div class="big">${safe(v.title)}</div>${v.ways ? ways.circles ? takeTurns : nearFar : ""}${v.sizes ? twoEyes(...v.sizes) : ""}${v.lines.map(line => `<p class="say">${safe(line)}</p>`).join("")}<div class="push"></div>` +
    buttons(...(v.stuck ? [["aim", "Check the camera"], ["skip", "Practice anyway"], ["next", "Try again", true]] : [["aim", "Stop"], ["skip", "Skip the lesson"], ["next", "Next", true]]))],
  tryout: v => ["", statusLine(v.yes ? "Try a yes" : "Try a no", "Nothing counts yet") + ask("", v.text) + (ways.circles ? twoCircles : balloonOnly) + buttons(["aim", "Stop"], ["skip", "Skip the lesson"])],

  question: v => ["", statusLine(`Question ${v.number}`, v.again ? "Asking again, to be sure" : "") + alarm(v) + ask("", v.text) + answerView(v) +
    `<div class="list"><b>Best guesses. Nothing is confirmed.</b>${v.top.slice(0, 3).map(s => `<div><span><span>${safe(s.say)}</span><span>${percent(s.chance)}%</span></span><span class="bar"><i style="width:${percent(s.chance)}%"></i></span></div>`).join("")}</div>` + pauseButton(v)],

  // The first check reads "Should I say: I'm cold. Yes, or no?" out loud. Here the sentence stands out instead.
  check: v => ["blue", statusLine(`Final check ${v.step + 1} of 3`, `Question ${v.number}`) + threeChecks(v.step) + alarm(v) +
    (v.step ? ask("", v.text) + `<p class="about">About to say: <b>${safe(v.sentence)}</b></p>` : ask("Should I say:", v.sentence)) + answerView(v) +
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
  intro: v => v.computer && ways.circles ? ["", statusLine("Set up", "1 of 3") + `<div class="big">You need this screen and your iPhone</div>${closeView}
    <dl class="steps">
      <dt>1</dt><dd><b>Lock your iPhone.</b> Lean it on its side against the bottom of this screen, back camera facing you.</dd>
      <dt>2</dt><dd><b>Sit close,</b> with your face about 30 cm from the iPhone. Both eyes must be in its picture.</dd>
      <dt>3</dt><dd><b>Stay indoors, away from windows.</b> Turn on a normal lamp, and turn this screen's brightness all the way up.</dd></dl>
    <p class="tell"><b>That's all.</b> Next, it finds your eye. Then it shows you how to answer, one step at a time, and lets you try.</p>
    <label class="alone"><input type="checkbox" data-alone${v.alone ? " checked" : ""}><span><b>Start by itself</b> once it sees your pupil.</span></label>
    <label class="alone"><input type="checkbox" data-sound${v.sound ? " checked" : ""}><span><b>Use sound too.</b> It works without.</span></label>
    <button class="line" data-do="way">Use a pen instead: near and far looks</button>
    <p class="tiny">The two circles slowly get brighter and darker. No pictures are saved or sent. This is a student prototype, not a medical device. Don't use it for medical decisions.</p>
    <p data-problem role="alert"></p>` + buttons(["demo", "Back to demo"], ["camera", "Start camera", true])] : v.computer ? ["", statusLine("Set up", "1 of 3") + `<div class="big">Set it up like this</div><p class="tell"><b>What this is for:</b> answering yes or no with your pupil, without moving or talking. It shrinks when you look at something close. The camera sees that.</p>${macView}
    <dl class="steps">
      <dt>iPhone</dt><dd>It becomes this computer's camera. Lock it and put it on a stand just below your view of this screen, back camera facing you. Both eyes must be in the picture.</dd>
      <dt>Pen</dt><dd>A real pen, taped to something so it stays still. <b>Looking at its tip means yes</b>, because looking at something near makes your pupil shrink.</dd>
      <dt>Screen</dt><dd><b>Looking at the balloon means no.</b> It is far away, so your pupil stays wide.</dd>
      <dt>Light</dt><dd>Indoors, away from windows, with one lamp to the side. Outside is too bright: it makes your pupil small already.</dd></dl>
    <p class="tell"><b>You don't have to remember this.</b> Next, it finds your eye. Then it shows you what to do, one step at a time, and lets you try.</p>
    <label class="alone"><input type="checkbox" data-alone${v.alone ? " checked" : ""}><span><b>Start practice by itself</b> once it sees your pupil.</span></label>
    <label class="alone"><input type="checkbox" data-sound${v.sound ? " checked" : ""}><span><b>Use sound too.</b> It works without.</span></label>
    <button class="line" data-do="way">Use only this screen, without a pen</button>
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

  aim: v => ["", statusLine("Set up", "2 of 3") + `<div class="big">${COMPUTER ? "Look at this screen" : "Put their eye in the middle"}</div>${v.note ? `<p class="alarm">${safe(v.note)}</p>` : ""}<div class="target"><canvas class="view" data-view width="400" height="400" role="img" aria-label="Camera view of the eye"></canvas></div><div class="checks" data-checks role="status"></div><p class="alarm" data-not-yet role="alert" hidden></p><p class="ready" data-ready hidden>Ready. Practice starts now.</p><p class="tiny" data-facts></p>
    <div class="cameras" hidden><b data-using></b><label>Camera <select id="cameras" data-cameras></select></label><p class="alarm" data-no-iphone hidden>Connect your iPhone, and this page switches to it by itself. Plug it into this computer with its cable, tap Trust if it asks, then lock it. If FaceTime shows it but this page doesn't, quit this browser with Cmd+Q and open it again. <button class="line" data-do="cameras">Look again</button></p></div><div class="push"></div>` +
    buttons(...(v.learned ? [["learn", "Practice again"], ["resume", "Continue", true]] : [["learn", "Start practice", true]]))],

  practice: v => ["", statusLine(`Practice ${Math.min(v.done + 1, v.of)} of ${v.of}`, "Set up, 3 of 3") + dots(v.done, v.of) + ask("", v.text) +
    (COMPUTER ? ways.circles ? twoCircles : balloonOnly : (/dot|wall/.test(v.text) ? sideView(v.text.includes("dot") ? "near" : "far") : "") + reading) +
    `<p class="push">${COMPUTER ? "It tells you which one to do. No questions yet." : "It learns this eye before it asks anything."}</p>` + buttons(["aim", "Stop"])],

  // The answer couldn't be read. It has the same background as practice, so the pupil has time to settle.
  missed: v => ["", statusLine(`Practice ${Math.min(v.done + 1, v.of)} of ${v.of}`, "Not counted") + dots(v.done, v.of) + `<div class="fill">${huge("I couldn't read that one.")}<p class="say">${safe(v.why)}</p><p class="say"><b>One more try.</b></p></div>` + buttons(["aim", "Stop"])],

  learned: v => v.works
    ? ["blue", statusLine("Practice done") + `<div class="fill">${huge("It can read this eye, but not perfectly.")}${dots(v.right, v.of)}<p class="say"><b>${v.right} of ${v.of}</b> practice answers read right${v.swing ? `. The pupil followed the circles by <b>${(100 * v.swing).toFixed(1)}%</b> of its size.` : `, before learning anything about this person. A near look shrank the pupil by <b>${percent(v.shrink)}%</b>.`}</p></div>` + buttons(["save", "Save numbers"], ["begin", "Start asking", true])]
    : ["yellow", statusLine("Practice done") + `<div class="fill">${huge(v.fixes ? "Yes and no looked the same." : "It can't read this eye yet.")}${v.fixes && ways.circles ? `<p class="say">It read ${v.right} of ${v.of} right. Your pupil has to follow the circle you look at more clearly.</p><ul class="fixes">${v.fixes.map(f => `<li>${safe(f)}</li>`).join("")}</ul>` : v.fixes ? `<p class="say">Your pupil shrank <b>${percent(v.near)}%</b> at the pen tip and <b>${percent(v.far)}%</b> at the balloon. The first has to be clearly bigger.</p><ul class="fixes">${v.fixes.map(f => `<li>${safe(f)}</li>`).join("")}</ul>` : ""}<p class="say">${v.fixes ? "" : "The pupil did nearly the same thing for near and far looks. "}${v.last ? "That was the third try, so it stops here. This method may not suit this person. If you fixed something in the setup, reload the page to start again." : v.fixes ? "" : "Check for glare on the pupil, and that the dot is 15 cm away. It won't ask questions until this works."}</p></div>` + buttons(["save", "Save numbers"], ...(v.last ? [["demo", "Back to demo"]] : v.fixes ? [["how", "Show me how again"], ["aim", "Try again", true]] : [["aim", "Try again", true]]))],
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
    this.goal = values.yes;            // on a computer: whether practice wants a yes, if it is practice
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
  // phase is what the eye is doing, and left is how many seconds until the balloon takes off.
  drawBalloon(phase, left, seen) {
    const up = phase === "Answer now", soon = left !== null && left > 0 && left <= 3;
    this.find("balloon").classList.toggle("up", up);
    const words = up ? (this.goal === undefined ? "Now" : this.goal ? "Now: the pen tip" : "Now: stay here") : TURNS[phase] && TURNS[phase][1] === "result" ? TURNS[phase][0] : phase === "Done" ? "Back to the balloon" : soon ? `Takes off in ${Math.ceil(left)}` : "Look at the balloon";
    if (this.find("read").textContent !== words) this.find("read").textContent = words;
    this.find("size").textContent = seen ? "" : "I can't see your eye.";
  }
  // light is how bright YES is, from 0 to 1. NO gets the rest, so together they always give the same light.
  drawCircles(light, phase, seen) {
    for (const [name, part] of [["yes", light], ["no", 1 - light]]) {
      const shade = Math.round(255 * (0.015 + 0.985 * part) ** (1 / 2.2));      // screens aren't linear: this makes the light itself add up
      this.box.querySelector(`[data-circle=${name}]`).style.background = `rgb(${shade},${shade},${shade})`;
    }
    const target = this.goal === undefined ? "your answer" : this.goal ? "YES" : "NO";
    const words = phase === "Answer now" ? `Keep looking at ${target}` : TURNS[phase] && TURNS[phase][1] === "result" ? TURNS[phase][0] : phase === "Done" ? "Done. You can blink." : `Look at ${target}. It starts soon.`;
    if (this.find("read").textContent !== words) this.find("read").textContent = words;
    this.find("size").textContent = seen ? "" : "I can't see your eye.";
  }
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
