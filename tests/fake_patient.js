// Runs inside the test browser before the app. Replaces the camera with a
// cartoon eye, and plays a patient who hears the questions and answers with
// the cartoon pupil. No person is involved.
(() => {
  const plan = window.PLAN = Object.assign({ target: "I'm cold", shrink: 0.2, blinkRate: 0.012, hideAfter: null }, window.PLAN_CHOICES);
  const heard = window.HEARD = [], tones = window.TONES = [];
  if (plan.pen) localStorage.way = "pen";
  window.FREEZE = false;
  let wantsNear = false, near = false, lamp = false, target = 0.46, size = 0.46, drift = 0, blink = 0;

  const mind = text => {                       // what this patient would answer
    if (/^I can see|^Paused|^Practice/.test(text)) return null;
    if (/^Look at (YES|NO)\.$/.test(text)) return text.includes("YES");
    if (/look at the (dot|pen tip)/.test(text)) return true;
    if (/looking at the (wall|balloon)/.test(text)) return false;
    if (text.startsWith("Should I say: ")) { window.OFFERED = text.slice(14); return window.OFFERED.startsWith(plan.target); }
    if (text === "Should I say it now?") return window.OFFERED.startsWith(plan.target);
    if (text === "Did I get it wrong?") return !window.OFFERED.startsWith(plan.target);
    const q = QUESTIONS.find(q => q.ask === text);
    return q ? fits(q, SENTENCES.find(s => s.say.startsWith(plan.target))) : null;
  };
  class Speech { constructor(text) { this.text = text; } }
  window.SpeechSynthesisUtterance = Speech;
  Object.defineProperty(window, "speechSynthesis", { value: {
    cancel() {},
    speak(s) { if (s.text.trim()) { heard.push(s.text); const m = mind(s.text); if (m !== null) wantsNear = m; } if (!plan.mute || !s.text.trim() || heard.length < 14) setTimeout(() => s.onend && s.onend(), 700); },
  } });
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) {
    const hz = this.frequency.value;
    tones.push([performance.now() / 1000, hz]);
    if (hz === 1150) setTimeout(() => { near = wantsNear; }, 400); else near = false;
    // Someone turns a lamp on during each answer, and off again afterwards.
    if (plan.lampAfter && heard.length > plan.lampAfter) setTimeout(() => { lamp = hz === 1150; }, 500);
    return start.apply(this, a);
  };

  // On a computer there is no sound: the patient reads the screen and watches the balloon.
  if (plan.computer) addEventListener("DOMContentLoaded", () => {
    const say = Voice.prototype.say;
    Voice.prototype.say = function (text) { if (this.muted) { heard.push(text); const m = mind(text); if (m !== null) wantsNear = m; } return say.call(this, text); };
    let was = false;
    setInterval(() => { const b = document.querySelector("[data-balloon]"), up = !!b && b.classList.contains("up"); if (up !== was) setTimeout(() => { near = up && wantsNear; }, 400); was = up; }, 50);
    // The cartoon has no face, so the face finder is replaced too..
    FaceFinder.load = async () => ({ find: () => plan.noFace ? null : [[540, 960, 82]] });
  });

  const c = document.createElement("canvas"), p = c.getContext("2d");
  c.width = 1080; c.height = 1920;
  const bell = () => Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(6.2832 * Math.random());
  const draw = () => {
    // With the two circles, the pupil follows the light of the one the patient looks at.
    const circle = document.querySelector(`[data-circle=${wantsNear ? "yes" : "no"}]`), shade = circle && +(circle.style.background.match(/\d+/) || [188])[0] / 255;
    target = circle ? 0.46 * (1 - plan.shrink * shade ** 2.2) : near || lamp ? 0.46 * (1 - plan.shrink) : 0.46;
    size += (target - size) * 0.12;
    drift = 0.97 * drift + 0.004 * bell();
    if (!blink && Math.random() < plan.blinkRate) blink = 4;
    const hidden = plan.hideAfter !== null && heard.length > plan.hideAfter;
    const open = blink || hidden ? 0.1 : 1;
    if (blink) blink--;
    const x = 540 + 2 * bell(), y = 960 + 2 * bell(), r = 82;
    p.fillStyle = "rgb(195,155,120)"; p.fillRect(0, 0, 1080, 1920);
    p.save();
    p.beginPath(); p.ellipse(540, 960, 200, 76 * open, 0, 0, 7); p.clip();
    p.fillStyle = "rgb(220,212,205)"; p.fillRect(300, 800, 480, 320);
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
  // Two cameras, like a Mac with an iPhone next to it.
  // The phone's name can be anything, and it can show up late.
  const phone = plan.phone || "My iPhone", cameras = !plan.computer ? [] : ["FaceTime HD Camera (5B00:3AA6)", ...(plan.late ? [] : [`${phone} Desk View Camera`, `${phone} Camera`])];
  if (plan.late) setTimeout(() => cameras.push(`${phone} Desk View Camera`, `${phone} Camera`), plan.late);
  MediaDevices.prototype.enumerateDevices = async () => cameras.map((label, i) => ({ kind: "videoinput", label, deviceId: String(i) }));
  MediaDevices.prototype.getUserMedia = async ({ video }) => {
    if (plan.noCamera) throw new DOMException("no", "NotAllowedError");
    const stream = c.captureStream(15), id = video.deviceId ? Number(video.deviceId.exact) : 0;
    if (plan.computer) Object.defineProperty(stream.getVideoTracks()[0], "label", { value: cameras[id] });
    return stream;
  };
})();
