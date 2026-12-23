// Runs after fake_patient.js. Copies ways that iPhone Safari is known or
// feared to misbehave. window.TROUBLE picks which. No iPhone is involved.
(() => {
  const T = window.TROUBLE = Object.assign({ w: 1080, h: 1920, zoomWorks: false, fps: 15 }, window.TROUBLE_CHOICES);
  const LOG = window.LOG = [], t0 = performance.now(), clock = () => +((performance.now() - t0) / 1000).toFixed(1);
  window.note = (kind, what) => LOG.push([clock(), kind, what]);
  window.APPROX = { x: 0, y: 0, scale: 1, blur: 0, two: false, ...T.eye };

  // ---- Speech. The patient only hears what is really spoken ----
  const patient = speechSynthesis.speak, Fake = SpeechSynthesisUtterance;
  window.SpeechSynthesisUtterance = class extends Fake { };
  let current = null;
  const stop = kind => { const s = current; current = null; if (!s) return; clearTimeout(s.timer); note("cut off", s.text); if (kind === "end") s.onend && s.onend(); else s.onerror && s.onerror({ error: "interrupted" }); };
  Object.defineProperty(speechSynthesis, "cancel", { value: () => stop(T.cancelEnds ? "end" : "error") });
  Object.defineProperty(speechSynthesis, "speak", { value: s => {
    if (!s.text.trim()) return;
    const mode = typeof T.speech === "function" ? T.speech(s) : T.speech;
    if (mode === "ignored") return note("not spoken", s.text);
    if (mode === "error") { note("not spoken", s.text); return setTimeout(() => s.onerror && s.onerror({ error: "synthesis-failed" }), 50); }
    const seconds = 0.4 + s.text.length * 0.065, late = mode === "late" ? 1.5 : 0.1;
    note("says", s.text);
    patient.call(speechSynthesis, { text: s.text });
    current = s;
    if (mode !== "nostart") setTimeout(() => current === s && s.onstart && s.onstart(), late * 1000);
    s.timer = setTimeout(() => { if (current === s) { current = null; note("said", ""); if (mode !== "noend") s.onend && s.onend(); } }, (late + seconds) * 1000);
  } });

  Object.defineProperty(speechSynthesis, "speaking", { get: () => !!current });

  // ---- Sound ----
  // SOUND: ok, interrupted (state says so, resume never settles) or silent (says running, clock stands still)
  window.SOUND = "ok";
  const base = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "state"), time = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "currentTime");
  Object.defineProperty(AudioContext.prototype, "state", { get() { return SOUND === "interrupted" ? "interrupted" : base.get.call(this); } });
  let stuck = 0;
  Object.defineProperty(AudioContext.prototype, "currentTime", { get() { const t = time.get.call(this); if (SOUND === "ok") stuck = t; return SOUND === "ok" ? t : stuck; } });
  const resume = AudioContext.prototype.resume;
  AudioContext.prototype.resume = function () {
    if (SOUND !== "ok" && window.IN_TAP) SOUND = "ok";
    return SOUND === "ok" ? resume.call(this) : new Promise(() => {});
  };
  addEventListener("click", () => { window.IN_TAP = true; setTimeout(() => { IN_TAP = false; }, 0); }, true);
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...a) {
    const f = this.frequency.value;
    if (SOUND !== "ok") { note("silent tone", f); return; }
    note(current ? "TONE OVER SPEECH" : "tone", f);
    return start.apply(this, a);
  };
  const stopTone = OscillatorNode.prototype.stop;
  OscillatorNode.prototype.stop = function (...a) { if (SOUND === "ok") stopTone.apply(this, a); };

  // ---- Picture ----
  const capture = HTMLCanvasElement.prototype.captureStream;
  HTMLCanvasElement.prototype.captureStream = function () {
    const from = this, out = window.OUT = document.createElement("canvas"), pen = out.getContext("2d");
    out.width = T.w; out.height = T.h;
    setInterval(() => {
      if (window.FREEZE) return;
      const { x, y, scale, blur, two } = APPROX, cx = out.width / 2 + x, cy = out.height / 2 + y;
      pen.fillStyle = "rgb(195,155,120)"; pen.fillRect(0, 0, out.width, out.height);
      pen.filter = blur ? `blur(${blur}px)` : "none";
      const put = (px, py) => pen.drawImage(from, 300, 800, 480, 320, px - 240 * scale, py - 160 * scale, 480 * scale, 320 * scale);
      put(two ? cx - 260 * scale : cx, cy);
      if (two) put(cx + 260 * scale, cy);
      pen.filter = "none";
    }, 1000 / T.fps);
    const stream = capture.call(out, T.fps), track = stream.getVideoTracks()[0];
    window.TRACK = track;
    if (T.zoom !== undefined) {
      track.getCapabilities = () => ({ zoom: { min: 0.5, max: 10 } });
      track.getSettings = () => ({ zoom: T.zoom === "none" ? undefined : T.zoom });
      track.applyConstraints = () => T.zoomHangs ? new Promise(() => {}) : Promise.resolve();
    }
    return stream;
  };
  const open = navigator.mediaDevices.getUserMedia;
  navigator.mediaDevices.getUserMedia = async wanted => {
    if (T.no4K && wanted.video.width && wanted.video.width.ideal > 1920) throw new DOMException("Invalid constraint", "OverconstrainedError");
    if (T.cameraBusy) throw new DOMException("The camera is in use", "NotReadableError");
    return open(wanted);
  };
  if (T.noFrameCallback) delete HTMLVideoElement.prototype.requestVideoFrameCallback;
  else {
    const real = HTMLVideoElement.prototype.requestVideoFrameCallback;       // LOSE: drops the callback that is waiting
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (f) { return real.call(this, (...a) => { if (window.LOSE) { if (LOSE !== "always") LOSE = false; return; } f(...a); }); };
  }
  window.hide = on => { Object.defineProperty(document, "hidden", { value: on, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };

  // ---- The rest ----
  Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { if (T.noWakeLock) throw new DOMException("no", "NotAllowedError"); return { released: false, release() { this.released = true; } }; } } });
  addEventListener("DOMContentLoaded", () => {
    PRACTICE.EACH = 2;
    if (T.slow) { const real = CameraEye.prototype.measureFrame; CameraEye.prototype.measureFrame = async function (t) { const m = await real.call(this, t); await wait(T.slow); return m; }; }
    const start = LiveApp.prototype.startCamera;
    LiveApp.prototype.startCamera = function () { window.LIVE = this; return start.call(this); };
    const show = Screen.prototype.show;
    Screen.prototype.show = function (name, v) { if (this.box.id === "live-screen") note("screen", name); return show.call(this, name, v); };
    const example = CameraEye.prototype.example;
    CameraEye.prototype.example = async function (text) { const e = await example.call(this, text); note("practice", `${/dot/.test(text) ? "yes" : "no"} ${e.row ? predict(e.row, STARTER).label : "spoiled"}`); return e; };
    const ask = CameraEye.prototype.ask;
    CameraEye.prototype.ask = async function (text, fact, stopped) {
      const a = await ask.call(this, text, fact, stopped), truth = fact(SENTENCES.findIndex(s => s.say.startsWith(PLAN.target)));
      const wrong = truth !== null && ["yes", "no"].includes(a.label) && (a.label === "yes") !== truth;
      note(wrong ? "FALSE ANSWER" : "answer", `${truth} ${a.label}`);
      return a;
    };
  });
})();
