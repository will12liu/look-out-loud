// Runs inside the test browser before the app. Replaces the camera with a
// cartoon eye, and plays a patient who hears the questions and answers with
// the cartoon pupil. No person is involved.
(() => {
  const plan = window.PLAN = Object.assign({ target: "I'm cold", shrink: 0.2, blinkRate: 0.012, hideAfter: null, gaze: false, moveHeadAfter: null, idleAfter: null, noDown: false, blinks: false, asleepAfter: null, noLook: false }, window.PLAN_CHOICES);
  const heard = window.HEARD = [], tones = window.TONES = [];
  window.FREEZE = false;
  let wantsNear = false, near = false, lamp = false, target = 0.46, size = 0.46, drift = 0, blink = 0;

  // Up/down: where the iris and the head are, in iris radiuses. Freckles give the skin something to follow.
  let look = 0, wantsUp = 0, head = 0, wantsHead = 0;
  const freckles = Array.from({ length: 1500 }, () => [Math.random() * 1400 - 160, Math.random() * 2240 - 160, 2 + 7 * Math.random(), Math.random() < 0.5 ? "rgba(120,80,60,.25)" : "rgba(235,205,175,.3)"]);

  const mind = text => {                       // what this patient would answer
    if (/look at the dot/.test(text)) return true;
    if (/looking at the wall/.test(text)) return false;
    if (/Answer (yes|no)\.$/.test(text)) return /yes\.$/.test(text);
    if (/look (up|down)\.$/.test(text)) return /up\.$/.test(text);
    if (text.startsWith("Should I say: ")) { window.OFFERED = text.slice(14); return window.OFFERED.startsWith(plan.target); }
    if (text === "Should I say it now?") return window.OFFERED.startsWith(plan.target);
    if (text === "Do you want a different sentence?") return !window.OFFERED.startsWith(plan.target);
    const q = QUESTIONS.find(q => q.ask === text);
    return q ? fits(q, SENTENCES.find(s => s.say.startsWith(plan.target))) : null;
  };
  // Answers by closing the eye for a bit over a second, at the right word.
  const close = text => {
    if (plan.idleAfter !== null && heard.length > plan.idleAfter) return;
    if (plan.blinks && text === (wantsNear ? "Yes?" : "No?")) setTimeout(() => { blink = 18; }, 900);
  };
  class Speech { constructor(text) { this.text = text; } }
  window.SpeechSynthesisUtterance = Speech;
  Object.defineProperty(window, "speechSynthesis", { value: {
    cancel() {},
    speak(s) { if (s.text.trim()) { heard.push(s.text); const m = mind(s.text); if (m !== null) wantsNear = m; close(s.text); } if (!plan.mute || !s.text.trim() || heard.length < 14) setTimeout(() => s.onend && s.onend(), 700); },
  } });
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) {
    const hz = this.frequency.value;
    tones.push([performance.now() / 1000, hz]);
    if (hz === 1150) setTimeout(() => { near = wantsNear; }, 400); else near = false;
    if (plan.gaze) {
      const answering = hz === 1150, idle = plan.idleAfter !== null && heard.length > plan.idleAfter;
      // Someone bumps the bed during each answer: the head moves, the eyes don't.
      const bumped = plan.moveHeadAfter !== null && heard.length > plan.moveHeadAfter;
      setTimeout(() => {
        wantsUp = !answering || idle || bumped || plan.noLook ? 0 : wantsNear ? 0.7 : plan.noDown ? 0 : -0.8;
        wantsHead = answering && bumped ? (wantsHead > 0 ? -0.6 : 0.6) : 0;
      }, 350);
    }
    // Someone turns a lamp on during each answer, and off again afterwards.
    if (plan.lampAfter && heard.length > plan.lampAfter) setTimeout(() => { lamp = hz === 1150; }, 500);
    return start.apply(this, a);
  };

  const c = document.createElement("canvas"), p = c.getContext("2d");
  c.width = 1080; c.height = 1920;
  const bell = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.2832 * Math.random());
  const draw = () => {
    look += (wantsUp - look) * 0.5; head += (wantsHead - head) * 0.4;
    target = (near && !plan.gaze) || lamp ? 0.46 * (1 - plan.shrink) : 0.46;
    size += (target - size) * 0.12;
    drift = 0.97 * drift + 0.004 * bell();
    if (!blink && Math.random() < plan.blinkRate) blink = 4;
    const hidden = (plan.hideAfter !== null && heard.length > plan.hideAfter) || (plan.asleepAfter !== null && heard.length > plan.asleepAfter);
    const open = blink || hidden ? 0.1 : 1;
    if (blink) blink--;
    const r = 82, lift = -head * r, x = 540 + 2 * bell(), y = 960 + 2 * bell() + lift - look * r;
    p.fillStyle = "rgb(195,155,120)"; p.fillRect(0, 0, 1080, 1920);
    if (plan.gaze) for (const [fx, fy, fr, color] of freckles) { p.fillStyle = color; p.beginPath(); p.arc(fx, fy + lift, fr, 0, 7); p.fill(); }
    p.save();
    p.beginPath(); p.ellipse(540, 960 + lift, 200, (plan.gaze ? 105 : 76) * open, 0, 0, 7); p.clip();
    p.fillStyle = "rgb(220,212,205)"; p.fillRect(300, 700, 480, 520);
    p.fillStyle = "rgb(72,48,38)"; p.beginPath(); p.arc(x, y, r, 0, 7); p.fill();
    p.fillStyle = "rgb(38,30,28)"; p.beginPath(); p.arc(x, y, r * (size + drift), 0, 7); p.fill();
    p.fillStyle = "rgb(240,240,240)"; p.fillRect(x + 10, y + 14, 20, 15);
    p.restore();
    if (lamp) {                                 // everything 25% brighter
      p.globalCompositeOperation = "color-dodge"; p.fillStyle = "rgb(51,51,51)"; p.fillRect(0, 0, 1080, 1920);
      p.globalCompositeOperation = "source-over";
    }
  };
  draw(); setInterval(() => { if (!window.FREEZE) draw(); }, 1000 / 15);
  MediaDevices.prototype.getUserMedia = async () => {
    if (plan.noCamera) throw new DOMException("no", "NotAllowedError");
    return c.captureStream(15);
  };
})();
