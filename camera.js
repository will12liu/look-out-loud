// The real thing: films one eye, measures the pupil or follows where it looks, and asks the questions.

const HOME_SECONDS = 1.9;   // this long before the tone, note where the resting eye is (up/down only)
const LOW_TONE = 500;       // the answer was read, relax
const ANSWER_TONE = 1150;   // answer now
const ZOOM = 2;
const NEEDED_WIDTH = 80;    // the iris must be this many pixels wide
const LIGHT_LIMIT = 0.12;   // if the picture gets this much brighter or darker, the answer isn't used
const LIGHT_CHANGED = "the light changed";
const STRAYED = "They weren't looking straight ahead before the tone.";
const STRAY = 0.25;          // up/down: this far from straight ahead, in iris radiuses
const ASLEEP = "The eye was closed too long, or before the word. They may be falling asleep.";
const NEAR_EDGE = 4;         // up/down and closing: this many iris radiuses around the eye must be in the picture
const MODEL_SECONDS = 90;   // stop waiting for the eye model after this long
let eyeModel = null;        // loaded once, then kept for the next start
const now = () => performance.now() / 1000;
const CHANGED = new Error("paused or stopped while waiting");
const SOUND_STOPPED = "The phone's sound stopped, so they can't hear the questions. Turn the volume up, turn off silent mode, then go on.";
const CAMERA_FROZE = "The camera picture froze. If it stays frozen, reload the page.";
const SPOILED = "Too many practice answers were spoiled by blinks, glare or changing light. Fix that, then start again.";
const FIND_EYE = "I can't see an eye. Point the back camera at one eye, about 35 centimeters away.";
const SLEEPY = "This phone may lock itself. In Settings, set Auto-Lock to Never.";
// The same reasons, for someone alone who only hears them.
const OUT_LOUD = {
  [SOUND_STOPPED]: "The sound stopped.",
  [CAMERA_FROZE]: "The camera picture froze. If it stays frozen, reload the page.",
  [SPOILED]: "I missed too many answers. Blinks, glare or changing light can do that.",
};

class CameraEye {
  constructor(voice, signal = "pupil") {
    this.voice = voice;
    this.tracker = new PupilTracker();
    this.gaze = new GazeTracker();
    this.setSignal(signal);
    this.patch = document.createElement("canvas");
    this.patch.width = this.patch.height = PATCH;
    this.patchPen = this.patch.getContext("2d", { willReadFrequently: true });
    this.turn = 0;            // goes up when a wait should be thrown away
    this.lastAnswer = -99;
    this.pupilSkipped = 0;
    this.drawn = 0;
    this.misreads = 0;        // unknown with a real eye, so never shown
    this.times = [];
    this.light = [];          // [time, brightness of the whole picture]
    this.piece = document.createElement("canvas");
    this.piecePen = this.piece.getContext("2d", { willReadFrequently: true });
    this.tiny = document.createElement("canvas");
    this.tinyPen = this.tiny.getContext("2d", { willReadFrequently: true });
    this.dot = document.createElement("canvas");
    this.dot.width = this.dot.height = 16;     // the picture shrunk to 16 x 16, to measure its brightness
    this.dotPen = this.dot.getContext("2d", { willReadFrequently: true });
  }

  // signal is "pupil", "gaze" or "blink", see signals.js.
  setSignal(signal) { this.signal = signal; this.words = SIGNALS[signal]; this.model = null; this.rest = null; this.gaze.far = signal === "blink"; this.gaze.setHome(null); }

  // ---- The camera ----

  async open() {
    if (!navigator.mediaDevices) throw new Error("Browsers only allow the camera on https pages.");
    const size = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
    const get = size => navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, ...size } });
    this.stream = await get(size).catch(e => {
      if (e.name === "NotAllowedError" || e.name === "NotFoundError") throw e;
      return get({ width: { ideal: 1920 }, height: { ideal: 1080 } });      // some cameras refuse 4K
    });
    // Use the camera's own zoom if the browser has it. If not, crop the picture.
    this.crop = ZOOM;
    const track = this.stream.getVideoTracks()[0], can = track.getCapabilities ? track.getCapabilities() : {};
    if (can.zoom && can.zoom.max >= ZOOM) {
      const check = () => { this.crop = Math.abs(track.getSettings().zoom - ZOOM) < 0.05 ? 1 : ZOOM; };   // some browsers ignore the request
      const zoomed = track.applyConstraints({ ...size, advanced: [{ zoom: ZOOM }] }).then(check, check);
      await Promise.race([zoomed, wait(3)]);           // or never answer it
    }
    this.lens = `${track.label || "unknown camera"}${can.focusDistance ? `, focus from ${can.focusDistance.min} m` : ""}`;
    track.addEventListener("ended", () => { if (this.running) this.onLost("The camera was stopped by the phone. Start it again."); });
    this.video = $("video");
    this.video.srcObject = this.stream;
    await Promise.race([this.video.play().catch(() => {}), wait(3)]);     // if it didn't start, loop() tries again
    if (typeof ort !== "undefined" && !eyeModel) {
      ort.env.wasm.wasmPaths = new URL("engine/", location.href).href;
      const loaded = loadNetwork(ort, "engine/eye_model.onnx").then(n => { eyeModel = n; }, e => { this.modelError = e.message; });  // without it, the tracker uses circles
      await Promise.race([loaded, wait(MODEL_SECONDS)]);
      if (!eyeModel && !this.modelError) this.modelError = "it took too long";
    }
    this.tracker.network = eyeModel;
    this.running = true;
    this.keepAwake();
    this.loop();
  }

  // Call from a tap: iPhones refuse this at other times.
  async keepAwake() {
    if (this.lock && !this.lock.released) return;
    try { this.lock = await navigator.wakeLock.request("screen"); } catch (e) { }     // refused, or not in this browser
    this.sleepy = !this.lock || this.lock.released;
    if (this.closed && this.lock) this.lock.release();
  }

  close() {
    this.running = false;
    this.closed = true;
    if (this.lock) this.lock.release();        // the phone may lock itself again
    this.cancel();
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
  }

  async loop() {
    let last = 0, pictureUsed = -1, newPicture = now(), retried = 0, problems = 0, waiting = 0, light = -1, frozen = false;
    this.pictures = 0;
    const counts = "requestVideoFrameCallback" in this.video;
    const count = () => { this.pictures++; if (this.running) listen(); };
    const listen = () => { this.video.cancelVideoFrameCallback(waiting); waiting = this.video.requestVideoFrameCallback(count); };
    if (counts) listen();
    const checkFrozen = t => { if (t - newPicture > 1.5 && !document.hidden) { newPicture = t; frozen = true; this.video.play().catch(() => {}); this.onHelp(CAMERA_FROZE); } };
    while (this.running) {
      await new Promise(requestAnimationFrame);
      const t = now();
      if (t - last < 1 / 15 - 0.005) continue;
      // A frozen picture would look like a steady pupil, which means "no".
      const picture = counts ? this.pictures : this.video.currentTime;
      if (picture === pictureUsed || !this.video.videoWidth) {       // no width: no picture has come yet
        if (t - newPicture > 0.5 && t - retried > 0.5) {
          retried = t;
          if (this.video.paused) this.video.play().catch(() => {});
          if (counts) listen();                        // a pause can lose the old request
        }
        checkFrozen(t);
        continue;
      }
      pictureUsed = picture;
      last = t;
      try {
        this.eye = await this.measureFrame(t);
        problems = 0;
        // Some browsers keep handing over the same picture. With a real eye the brightness always changes a little.
        const newest = this.light[this.light.length - 1][1];
        if (!this.eye || newest !== light) { light = newest; newPicture = t; frozen = false; } else if (this.running) checkFrozen(t);
      } catch (e) {
        console.error(e);
        if (++problems === 10 && this.running) this.onLost(`The camera picture couldn't be read. ${e.message}`);
        continue;
      }
      this.times = this.times.filter(s => s > t - 2).concat(t);
      if (this.running && !frozen) this.onFrame(t);
    }
  }

  // The part of the camera picture in use: all of it, or the middle if the camera can't zoom.
  view() {
    const { videoWidth, videoHeight } = this.video, w = Math.round(videoWidth / this.crop), h = Math.round(videoHeight / this.crop);
    return { left: Math.round((videoWidth - w) / 2), top: Math.round((videoHeight - h) / 2), w, h };
  }

  async measureFrame(t) {
    const { video, piece, piecePen, tiny, tinyPen, tracker } = this, { left, top, w, h } = this.view();
    if (tiny.width !== SEARCH_WIDTH || tiny.height !== Math.round(h * SEARCH_WIDTH / w)) {
      tiny.width = SEARCH_WIDTH; tiny.height = Math.round(h * SEARCH_WIDTH / w);
    }
    this.dotPen.drawImage(video, left, top, w, h, 0, 0, 16, 16);
    const pixels = this.dotPen.getImageData(0, 0, 16, 16).data;
    this.light = this.light.filter(p => p[0] > t - 10);
    this.light.push([t, pixels.reduce((sum, v, i) => i % 4 === 3 ? sum : sum + v, 0)]);
    if (this.gaze.home) {
      const [x, y, side] = this.gaze.square();
      this.patchPen.clearRect(0, 0, PATCH, PATCH);
      this.patchPen.drawImage(video, left + x, top + y, side, side, 0, 0, PATCH, PATCH);
      await this.gaze.addPatch(this.patchPen.getImageData(0, 0, PATCH, PATCH).data, t, tracker.network);
      // The pupil isn't needed now, only a rough idea of where the eye is. Skipping it saves the phone work.
      if (this.pupilSkipped++ % 3) return this.eye;
    }
    let small = null;
    if (tracker.wantsSmall()) {
      tinyPen.drawImage(video, left, top, w, h, 0, 0, tiny.width, tiny.height);
      small = tinyPen.getImageData(0, 0, tiny.width, tiny.height);
    }
    // Copies only the part around the eye. A whole 4K picture 15 times a second is a lot for a phone.
    const getArea = (x, y, aw, ah) => {
      if (piece.width < aw || piece.height < ah) { piece.width = Math.max(piece.width, aw); piece.height = Math.max(piece.height, ah); }
      piecePen.drawImage(video, left + x, top + y, aw, ah, 0, 0, aw, ah);
      return piecePen.getImageData(0, 0, aw, ah).data;
    };
    return tracker.addFrame(getArea, w, h, t, small);
  }

  // Light shrinks the pupil too, and that looks the same as a near look.
  // Compares each second of the answer with the 2 seconds before the tone.
  lightChanged(tone) {
    const brightness = (from, to) => middle(this.light.filter(p => p[0] - tone >= from && p[0] - tone < to).map(p => p[1]));
    const before = brightness(-2, 0.2);
    return [0.2, 1, 2, 3, 4].some(s => Math.abs(brightness(s, s + 1) / before - 1) > LIGHT_LIMIT);
  }

  // What the aiming screen needs to know.
  health() {
    // Raw readings over 5 seconds, so one blink or a slow phone isn't taken for glare.
    const recent = this.tracker.found.filter(f => f.t > now() - 5);
    const last = recent.filter(f => f.m && f.t > now() - 1).pop();      // so a blink doesn't look like a lost eye
    const width = last ? Math.round(2 * last.m.eye[2]) : 0;
    const { left, top } = this.view(), { videoWidth, videoHeight } = this.video, [x, y] = last ? last.m.eye : [0, 0];
    const edge = Math.min(left + x, top + y, videoWidth - left - x, videoHeight - top - y);     // from the eye to the nearest edge
    return {
      found: !!last,
      inside: this.signal === "pupil" || edge > NEAR_EDGE * width / 2,
      width,
      enough: recent.length >= 10,
      clear: recent.length >= 10 && recent.filter(f => f.m).length / recent.length > 0.75,
      speed: this.times.length / 2,
      facts: `${this.video.videoWidth} x ${this.video.videoHeight}, ${this.crop === 1 ? "camera zoom" : "no camera zoom"}, iris ${width} pixels, ${Math.round(this.times.length / 2)} pictures a second. ${this.lens}${this.modelError ? `. Model error: ${this.modelError}` : ""}`,
    };
  }

  drawView(canvas) {
    const pen = canvas.getContext("2d"), side = canvas.width, { video } = this, { left, top, w, h } = this.view();
    pen.fillStyle = "#000"; pen.fillRect(0, 0, side, side);
    if (!this.eye) {               // no eye yet: show everything, to help aim
      const s = side / Math.max(w, h);
      pen.drawImage(video, left, top, w, h, (side - w * s) / 2, (side - h * s) / 2, w * s, h * s);
      return;
    }
    const [x, y, r] = this.eye.eye, reach = r * 2;
    pen.drawImage(video, left + x - reach, top + y - reach, 2 * reach, 2 * reach, 0, 0, side, side);
    const trace = this.tracker.recent(1), latest = trace.length ? trace[trace.length - 1].ratio : null;
    pen.lineWidth = 3;
    for (const [size, color] of [[1, "#a9c8ff"], [latest, "#ffc83d"]]) if (size) {
      pen.strokeStyle = color; pen.beginPath(); pen.arc(side / 2, side / 2, size * r * side / 2 / reach, 0, 7); pen.stroke();
    }
  }

  // For the graph on the screen.
  trace() {
    if (this.signal === "gaze") return this.gaze.trace().map(p => ({ t: p.t, ratio: p.up }));
    if (this.signal === "pupil") return this.tracker.recent(8);
    if (this.rest === null) return [];
    return this.gaze.found.map(f => { const shut = isShut(f, this.rest); return { t: f.t, ratio: shut === null ? null : shut ? 0 : 1 }; });
  }

  // ---- One answer ----

  // Waits for something, unless this answer is dropped meanwhile.
  async unlessDropped(promise) {
    const turn = this.turn;
    const result = await Promise.race([promise, new Promise(done => { this.wake = done; })]);
    if (turn !== this.turn) throw CHANGED;
    return result;
  }

  // Not for near/far: remember where the eye is while it rests.
  noteHome() {
    const seen = this.tracker.found.filter(f => f.m && f.t > now() - 1).map(f => f.m.eye), { off: was } = this.gaze;
    let off = this.gaze.offCenter();
    // Already off last time, and the eye hasn't moved since: then this is their straight ahead. Otherwise one wrong reading would spoil every answer after it.
    if (was && off !== null && Math.abs(off - was) <= STRAY) off = 0;
    // For example, still looking up from the last answer. If that can't be told, don't trust it either.
    this.strayed = off === null ? !!this.gaze.home && this.gaze.found.length > 0 : Math.abs(off) > STRAY;
    this.gaze.setHome(seen.length ? [0, 1, 2].map(i => middle(seen.map(eye => eye[i]))) : null, this.strayed && off || 0);
  }

  // Says something. If they can't have heard it, it pauses.
  async sayOrPause(text) {
    let heard = await this.unlessDropped(this.voice.say(text));
    if (!heard) heard = await this.unlessDropped(this.voice.say(text));     // once more before giving up
    if (!heard) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
  }

  // Says something, waits for the rest, plays the tone and watches the answer.
  // Gives back when the tone played. If they can't have heard it, it pauses.
  async watch(text) {
    this.turn++;
    const began = now();
    this.phase = this.words.resting;
    this.toneAt = null;
    await this.sayOrPause(text);
    const rested = Math.max(this.lastAnswer, began) + this.words.rest;
    if (this.signal === "gaze") {
      await this.unlessDropped(wait(Math.max(0, rested - now() - HOME_SECONDS)));
      this.noteHome();
      await this.unlessDropped(wait(HOME_SECONDS));
    } else await this.unlessDropped(wait(Math.max(0.6, rested - now())));
    if (!await this.unlessDropped(this.voice.wake())) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    this.voice.tone(ANSWER_TONE);
    this.toneAt = now();
    this.phase = "Answer now";
    await this.unlessDropped(wait(this.words.seconds));
    // If they can't hear the low tone, they may still be looking at the dot when the next one starts.
    if (!await this.unlessDropped(this.voice.wake())) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    this.voice.tone(LOW_TONE);
    this.lastAnswer = now();
    return this.toneAt;
  }

  // Says something, then "Yes?" and "No?", and watches for one long closing of the eye.
  // Gives back {read: "yes" | "no" | "unsure", why}.
  async watchBlink(text) {
    this.turn++;
    this.phase = this.words.resting;
    this.toneAt = this.rest = null;
    await this.sayOrPause(text);
    await this.unlessDropped(wait(Math.max(0, this.lastAnswer + this.words.rest - 1 - now())));
    this.noteHome();
    await this.unlessDropped(wait(1));
    this.rest = restingShade(this.gaze.found, now() - 1, now());
    const done = (read, why = "") => {
      this.voice.tone(LOW_TONE);
      this.lastAnswer = now();
      return { read, why, seconds: this.rest === null ? [] : closings(this.gaze.found, this.rest).map(c => +((c.to ?? now()) - c.from).toFixed(2)) };
    };
    if (this.rest === null) return done("unsure", "the eye was hidden");
    for (const read of ["yes", "no"]) {
      if (read === "yes") this.toneAt = now();
      this.phase = read === "yes" ? "Close now for yes" : "Close now for no";
      await this.sayOrPause(read === "yes" ? "Yes?" : "No?");
      // A closing that began before they heard the word could belong to the other one, so it doesn't count.
      const from = now() - BLINK.EARLY, to = now() + BLINK.LISTEN;
      let seen;
      do {
        await this.unlessDropped(wait(0.1));
        seen = blinkAt(this.gaze.found, this.rest, from, to);
      } while (seen === "closing" || (now() < to && seen !== "closed" && seen !== "asleep"));
      if (seen === "closed") return done(read);
      if (seen === "asleep") return done("unsure", ASLEEP);
      if (seen === "hidden") return done("unsure", "the eye was hidden");      // it could have been this word, so don't go on
    }
    return done("unsure", "the change was not clear");
  }

  async read(text) {
    if (this.signal === "blink") {
      const { read, why } = await this.watchBlink(text);
      return { label: read, chance: { yes: 0.95, no: 0.05, unsure: null }[read], why };
    }
    const tone = await this.watch(text);
    if (this.signal === "gaze") return this.strayed ? { label: "unsure", chance: null, why: STRAYED } : readGaze(gazeMoves(this.gaze.trace(), tone), this.model);
    return this.lightChanged(tone) ? { label: "unsure", chance: null, why: LIGHT_CHANGED } : this.tracker.answer(tone, this.model);
  }

  // Used by Conversation. After a pause it gives back "paused".
  async ask(text, fact, stopped) {
    try {
      const answer = await this.read(text);
      this.phase = { yes: "Yes", no: "No", unsure: "Unsure" }[answer.label];
      await this.unlessDropped(wait(1));
      return answer;
    } catch (e) {
      if (e !== CHANGED) throw e;
      if (this.resumed && !stopped()) await this.resumed;
      return { label: "paused" };
    }
  }

  // Used in practice. Gives back the features, or null if too much was hidden or the light changed.
  async example(text) {
    if (this.signal === "blink") {
      const row = await this.watchBlink(text);
      const trace = this.trace().map(p => ({ t: +(p.t - this.toneAt).toFixed(3), open: p.ratio }));
      await this.unlessDropped(wait(0.6));
      return { row: row.why === "the eye was hidden" ? null : row, trace };
    }
    const tone = await this.watch(text);
    if (this.signal === "gaze") {
      const trace = this.gaze.trace();
      await this.unlessDropped(wait(0.4));
      return { row: this.strayed ? null : gazeMoves(trace, tone), trace: trace.map(p => ({ t: +(p.t - tone).toFixed(3), up: p.up })) };
    }
    const trace = choosePupils(this.tracker.found).filter(p => p.t > tone - 2);
    await this.unlessDropped(wait(0.4));               // so the next words don't start over the low tone
    return { row: this.lightChanged(tone) ? null : makeFeatures(trace, tone, SHAPE), trace: trace.map(p => ({ t: +(p.t - tone).toFixed(3), ratio: p.ratio })) };
  }

  pause() {
    if (this.resumed) return;
    this.resumed = new Promise(done => { this.resume = () => { this.resumed = null; done(); }; });
    this.dropAnswer();
  }
  // Without the low tone, someone interrupted mid-answer would keep looking at
  // the dot, and the next answer would have nothing to compare with.
  dropAnswer() { this.turn++; this.gaze.setHome(null); if (this.wake) this.wake(); this.voice.hush(); this.voice.tone(LOW_TONE); this.lastAnswer = now(); }
  cancel() { this.dropAnswer(); const go = this.resume; this.resumed = null; if (go) go(); }

  redraw() {}
  explain(why) {
    if (why === LIGHT_CHANGED) return "The light changed, and light moves the pupil too. Keep the room steady.";
    return why === STRAYED || why === ASLEEP ? why : why === "the change was not clear" ? this.words.small : this.words.hidden;
  }
  // Gives back whether there was a pause.
  async breather() {
    const turn = this.turn;
    await Promise.all([wait(1.6), this.voice.say("I couldn't tell. I'll ask again.")]);
    await this.resumed;
    return turn !== this.turn;
  }
  async needsHelp(why) { this.onHelp(why); await this.resumed; }
}

// Connects the camera to the caregiver's screens.
class LiveApp {
  constructor(box, voice) {
    this.voice = voice;
    this.refused = {};        // how often practice failed, for each way of answering
    this.screen = new Screen(box, {
      demo: () => { location.hash = ""; },
      camera: () => this.startCamera(),
      aim: () => { this.alone = !!this.solo && /^(learned|tryNear)/.test(this.screen.name); this.aim(); },
      near: () => { this.choice = "pupil"; this.useSignal("pupil"); this.alone = !!this.solo; this.aim(); },
      other: () => this.open(),
      learn: () => this.learn(),
      begin: () => this.ready(),
      restart: () => this.ready(),
      pause: () => this.pause(),
      resume: () => this.resume(),
      again: () => { this.tapped(); sayFinal(voice, this.screen, this.said); },
      save: () => this.save(),
    });
    // Any tap means someone is here, and it can bring the sound back.
    box.addEventListener("click", () => { this.telling = null; if (this.eye) this.voice.unlock(); }, true);
    document.addEventListener("visibilitychange", () => {
      if (!this.eye || !this.eye.running) return;
      if (document.hidden) { this.pause("The screen was turned off or the app was left."); this.voice.forget(); }
      else { this.eye.keepAwake(); $("video").play().catch(() => {}); }
    });
  }

  open() { this.close(); this.screen.show("intro", { alone: this.solo, choice: this.choice, over: Object.keys(SIGNALS).filter(s => this.overFor(s)) }); }

  // After three refusals, that way of answering isn't offered again: with enough tries, luck would pass.
  overFor(signal) { return (this.refused[signal] || 0) >= PRACTICE.TRIES; }
  close() {
    if (this.talk) this.talk.stop();
    if (this.eye) this.eye.close();
    this.voice.hush();
    this.talk = this.eye = this.learning = this.speaking = this.telling = null;
  }

  // iPhones only allow sound and a screen that stays on right after a tap.
  tapped() { this.speaking = null; this.voice.unlock(); this.eye.keepAwake(); }

  // Gives back whether it was spoken to the end. If the phone couldn't say it, it beeps.
  async speak(text) {
    const mine = this.speaking = {}, heard = await this.voice.say(text);
    if (mine !== this.speaking) return false;          // something newer took over
    if (!heard) await this.voice.alert();
    if (mine === this.speaking) this.speaking = null;
    return heard;
  }

  // For things they have to act on: three times, or until someone taps.
  async tell(text) {
    const mine = this.telling = {};
    for (let i = 0; i < 3 && mine === this.telling; i++) { await this.speak(text); await wait(8); }
  }

  async startCamera() {
    this.voice.unlock();
    this.alone = this.solo = this.screen.find("alone").checked;
    this.choice = this.screen.box.querySelector("[name=signal]:checked").value;
    const problem = text => { const line = this.screen.find("problem"); line.textContent = text; line.scrollIntoView({ block: "center" }); };
    problem("Starting the camera…");
    if (this.starting) return;            // they left and came back while it was starting
    this.starting = true;
    const { choice } = this, kept = this.model && (choice === this.signal || (choice === "auto" && this.learnedBy === "auto"));
    if (!kept) { this.model = null; this.signal = choice === "auto" ? TRY_FIRST[0] : choice; }
    this.screen.signal = this.signal;
    this.stops = 0;
    this.warned = false;
    if (this.alone) this.speak("Starting. If the phone asks, allow the camera. Then put it on the stand, with the back camera facing one eye.");
    const still = setInterval(() => { if (this.alone && !this.speaking && location.hash === "#camera") this.speak("Still starting. Please wait."); }, 10000);
    const eye = new CameraEye(this.voice, this.signal);
    eye.keepAwake();                    // right after the tap, before the camera question
    eye.model = this.model || null;     // the phone stopped the camera: keep what practice taught
    eye.onFrame = t => { if (this.eye === eye) this.everyFrame(t); };
    eye.onHelp = why => { if (this.eye === eye) this.pause(why); };
    eye.onLost = why => { if (this.eye === eye) { const model = eye.model; this.open(); this.model = model; this.screen.find("problem").textContent = why; this.tell(why); } };
    try {
      await eye.open();
    } catch (e) {
      eye.close();
      const why = e.name === "NotAllowedError" ? "The camera is blocked. In Safari, tap the button at the left of the address bar. Tap Website Settings, then Camera, then Allow. Then reload this page." : ["NotFoundError", "OverconstrainedError"].includes(e.name) ? "No camera found. Open this page on a phone, or go back to the demo." : `The camera didn't start. ${e.message}`;
      if (location.hash !== "#camera") return;
      problem(why);
      if (this.alone) this.tell(why);
      return;
    } finally { this.starting = false; clearInterval(still); }
    if (location.hash !== "#camera") return eye.close();   // they left while it was starting
    this.eye = eye;
    this.model = null;
    this.aim();
  }

  everyFrame(t) {
    const { eye, screen } = this;
    if (screen.name === "aim") {
      eye.drawView(screen.find("view"));
      if (t - (this.checkedAt || 0) < 0.5) return;
      this.checkedAt = t;
      const h = eye.health(), { part } = eye.words, checks = [
        [h.found, "Eye found", "Looking for an eye. Center one eye in the picture.", FIND_EYE],
        [h.inside, "", "Move the phone so the eye is nearer the middle."],
        [h.width >= NEEDED_WIDTH, "Close enough", "Move the phone closer."],
        [h.clear, `${part[0].toUpperCase()}${part.slice(1)} is clear`, h.enough ? `Can't see the ${part} well. Move the lamp or cover reflections.` : `Checking the ${part}. Hold still.`],
      ];
      if (this.alone) {
        if (!this.voice.canPlay()) this.voice.wake();
        const more = [[this.voice.canPlay(), "", "The sound stopped. Tap the phone's screen."], [eye.tracker.network, "", "The eye model didn't load. Reload the page."], [!eye.sleepy || this.warned, "", SLEEPY]];
        this.guide(t, [...more, ...checks].find(([ok]) => !ok));
      }
      if (eye.sleepy) checks.push([false, "", SLEEPY]);
      if (h.speed < 8) checks.push([false, "", "This phone is running slowly, so answers may be less reliable."]);
      if (!eye.tracker.network) checks.push([false, "", "The eye model didn't load, so a weaker method is in use. Close this tab and open it again."]);
      screen.find("facts").textContent = h.facts;
      const html = checks.filter(([ok, good]) => !ok || good).map(([ok, good, bad]) => `<div class="${ok ? "ok" : ""}">${ok ? good : bad}</div>`).join("");
      if (html !== this.checksShown || !screen.find("checks").innerHTML) screen.find("checks").innerHTML = this.checksShown = html;
    } else if (screen.find("line") && screen.name !== "unsure") {
      if (eye.drawn++ % 3) return;                    // drawing is slow, so not every frame
      const start = eye.toneAt === null ? t - 2 : eye.toneAt - 2;
      screen.drawTrace(eye.trace(), start, start + 2 + eye.words.seconds, eye.phase);
    }
  }

  // For someone doing this alone, who can't see the screen: says what to fix,
  // then starts practice once everything has been fine for 3 seconds.
  guide(t, problem) {
    const text = problem ? problem[3] || problem[2] : "";
    if (text !== this.guiding) { this.guiding = text; this.guidingSince = t; }
    if (this.speaking) return;                         // never talk over itself
    const steady = t - this.guidingSince, quiet = t - this.guidedAt, same = text === this.guided;
    if (quiet < (!same ? 1.5 : this.repeats < 6 ? 6 : 20)) return;
    if (steady < (text ? 2 : 3) && !(text && quiet > 8)) return;     // if it keeps changing, say the newest one anyway
    this.repeats = same ? this.repeats + 1 : 0;
    this.guided = text;
    if (text === SLEEPY) this.warned = true;
    this.speak(text || `I can see your ${this.eye.words.part}. ${this.eye.model ? this.eye.words.start : this.choice === "auto" ? "Keep your head still. Let's find out which way of answering works for you." : this.eye.words.guide}`).then(heard => {
      this.guidedAt = now();
      // Only if they heard it, and the eye didn't get lost while it was talking.
      if (heard && !text && !this.guiding && this.alone && this.screen.name === "aim") this.eye.model ? this.begin() : this.learn();
    });
  }

  aim(note) {
    if (this.learning) { this.learning = false; this.speaking = null; this.eye.cancel(); }
    this.eye.gaze.setHome(null);         // stop following it, so the pupil is measured in every picture again
    this.guiding = this.guided = null;
    this.guidedAt = now();
    this.screen.show("aim", { learned: !!(this.talk || this.eye.model), turned: this.eye.signal === "gaze" && !!this.eye.model, note });
  }

  // Practice can't go on. Someone alone hears why, and guide() starts it again when all is well.
  stopPractice(why) {
    this.aim(why);
    if (!this.alone) { this.speak("Practice stopped. I need help from your caregiver."); return; }
    if (++this.stops < 4) { this.speak(`Practice stopped. ${OUT_LOUD[why] || why}`); return; }
    this.alone = false;
    this.tell("Practice keeps stopping. Please look at the screen.");
  }

  useSignal(signal) { this.signal = this.screen.signal = signal; this.eye.setSignal(signal); }

  // Practice. With "Find out for me", a way that doesn't work leads to the next one.
  async learn() {
    this.tapped();
    if (this.talk) { this.talk.stop(); this.talk = null; }
    const { eye } = this, mine = this.learning = {}, auto = this.choice === "auto" && !eye.model;     // practicing again keeps what worked
    let result = null;
    try {
      const list = auto ? TRY_FIRST.filter(s => !this.overFor(s)) : [this.signal];
      for (const signal of list) {
        if (auto) {
          const first = signal === list[0];
          this.useSignal(signal);
          this.screen.show("practice", { text: signal === "gaze" ? "Trying looking up and down." : "Trying closing the eyes.", done: 0, of: 2 * eye.words.each() });
          await eye.unlessDropped(this.voice.say(`${first ? "" : "That didn't work well. "}Let's try ${signal === "gaze" ? "looking up and down" : "closing your eyes"}. ${eye.words.guide}`));
          if (mine !== this.learning) return;
        }
        result = await this.practice(mine, auto);
        if (!result) return;
        if (result.works) break;
        this.refused[signal] = (this.refused[signal] || 0) + 1;
      }
    } catch (e) { if (e !== CHANGED) throw e; return; }
    this.learning = false;
    this.learnedBy = this.choice;
    eye.model = result.works ? result.model : null;
    if (this.alone) this.tell(result.works ? "Practice is done. It can read your eye. Look at the screen." : "Practice is done. It can't read your eye yet. Look at the screen.");
    this.alone = false;       // from here on, they can read the screen
    const screen = auto && !result.works ? "tryNear" : { pupil: "learned", gaze: "learnedGaze", blink: "learnedBlink" }[eye.signal];
    this.screen.show(screen, { ...result, last: auto ? TRY_FIRST.every(s => this.overFor(s)) : this.overFor(eye.signal) });
  }

  // One way of answering: asks for answers in random order and scores them.
  // In a hurry, it stops as soon as too many went wrong. Gives back null if practice was stopped.
  async practice(mine, hurry) {
    const { eye } = this, { words } = eye;
    const todo = [], rows = [], labels = [], traces = [];
    let missed = 0, wrong = 0, unread = "", of = 0, result = null;
    const addRound = () => {
      for (let i = 0; i < words.each(); i++) todo.push(1, 0);
      todo.sort(() => Math.random() - 0.5);
      of += todo.length;
    };
    addRound();
    while (todo.length) {
      const yes = todo.shift();
      const text = yes ? words.yes : words.no;
      this.screen.show("practice", { text, done: rows.length, of });
      const { row, trace } = await eye.example(unread + text);
      if (mine !== this.learning) return null;
      unread = row ? "" : "I couldn't read that one. ";
      if (hurry && !(row && words.clear(row, yes)) && ++wrong > words.misses + 1) { result = { works: false }; break; }
      if (row) {
        rows.push(row); labels.push(yes); traces.push(trace);
        if (todo.length) continue;
        result = words.learn(rows, labels);
        if (!result.more) break;
        addRound();
        this.screen.show("practice", { text: "Almost clear. A few more, to be sure.", done: rows.length, of });
        await eye.unlessDropped(this.voice.say("Almost clear. Let's do a few more, to be sure."));
        continue;
      }
      todo.push(yes);                                     // blinks or a light change: try this one again later
      if (++missed === 5) { this.stopPractice(SPOILED); return null; }
      for (let i = 0; i < 5 && this.alone && !eye.health().found; i++) {
        await eye.unlessDropped(this.speak(FIND_EYE));
        await eye.unlessDropped(wait(4));
      }
    }
    this.practiceData = { made: new Date().toISOString(), signal: eye.signal, features: words.data, labels, rows, traces, camera: eye.health().facts, network: !!eye.tracker.network, right: result.right, of: result.of, gap: result.gap };
    return result;
  }

  // Someone alone needs time to get back in front of the camera, so aim out loud first.
  ready() {
    if (!this.solo) return this.begin();
    if (this.talk) { this.talk.stop(); this.talk = null; }
    this.alone = true;
    this.aim();
  }

  async begin() {
    this.alone = false;
    this.tapped();
    if (this.talk) this.talk.stop();
    const talk = this.talk = new Conversation(this.eye, this.screen, this.voice, true);
    try { this.said = await talk.run(); if (this.talk === talk) this.talk = null; }
    catch (e) { if (e !== STOPPED) throw e; }
  }

  pause(why) {
    if (this.learning) return this.stopPractice(why);
    if (this.screen.name === "aim" && why === CAMERA_FROZE) {
      this.screen.find("checks").innerHTML = this.checksShown = "<div>The camera picture is frozen. Wait a few seconds. If it stays frozen, reload the page.</div>";
      if (this.alone) this.guide(now(), [false, "", OUT_LOUD[CAMERA_FROZE]]);
      return;
    }
    if (!this.talk || this.eye.resumed) return;
    this.eye.pause();
    this.screen.show("paused", { why });
    if (why) this.tell(this.solo ? "Paused. Please look at the screen." : "Paused. I need help from your caregiver."); else this.speak("Paused. You can rest.");
  }
  resume() {
    if (!this.eye.resumed) return this.eye.model && this.begin();
    this.tapped();
    this.eye.resume();
  }

  // Only numbers, no pictures. Nothing leaves the phone unless this is tapped.
  save() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(this.practiceData)], { type: "application/json" }));
    link.download = `${this.practiceData.signal}-practice.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 300000);
  }
}
