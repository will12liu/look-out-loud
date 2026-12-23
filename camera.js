// The real thing: films one eye, measures the pupil and asks the questions.

const REST_SECONDS = 6;     // looking far before each answer, same as the training sessions
const LOW_TONE = 500;       // the answer was read, relax
const ANSWER_TONE = 1150;   // answer now
const ZOOM = 2;
const NEEDED_WIDTH = 140;   // the iris must be this many pixels wide
const LIGHT_LIMIT = 0.12;   // if the picture gets this much brighter or darker, the answer isn't used
const LIGHT_CHANGED = "the light changed";
const now = () => performance.now() / 1000;
const CHANGED = new Error("paused or stopped while waiting");
const SOUND_STOPPED = "The phone's sound stopped, so they can't hear the questions. Turn the volume up, turn off silent mode, then tap Continue.";
const CAMERA_FROZE = "The camera picture froze. If it stays frozen after Continue, reload the page.";

class CameraEye {
  constructor(voice) {
    this.voice = voice;
    this.tracker = new PupilTracker();
    this.model = null;
    this.turn = 0;            // goes up when a wait should be thrown away
    this.lastAnswer = -99;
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

  // ---- The camera ----

  async open() {
    if (!navigator.mediaDevices) throw new Error("Browsers only allow the camera on https pages.");
    const size = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, ...size },
    });
    // Use the camera's own zoom if the browser has it. If not, crop the picture.
    this.crop = ZOOM;
    const track = this.stream.getVideoTracks()[0], can = track.getCapabilities ? track.getCapabilities() : {};
    if (can.zoom && can.zoom.max >= ZOOM) {
      await track.applyConstraints({ ...size, advanced: [{ zoom: ZOOM }] }).catch(() => {});
      if (Math.abs(track.getSettings().zoom - ZOOM) < 0.05) this.crop = 1;   // some browsers ignore the request
    }
    this.lens = `${track.label || "unknown camera"}${can.focusDistance ? `, focus from ${can.focusDistance.min} m` : ""}`;
    track.addEventListener("ended", () => { if (this.running) this.onLost("The camera was stopped by the phone. Start it again."); });
    this.video = $("video");
    this.video.srcObject = this.stream;
    await this.video.play();
    if (typeof ort !== "undefined" && !this.tracker.network) {
      ort.env.wasm.wasmPaths = new URL("engine/", location.href).href;
      await loadNetwork(ort, "engine/eye_model.onnx").then(n => { this.tracker.network = n; }, e => { this.modelError = e.message; });  // without it, the tracker uses circles
    }
    this.running = true;
    this.keepAwake();
    this.loop();
  }

  // Call from a tap: iPhones refuse this at other times.
  keepAwake() { if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(() => {}); }

  close() {
    this.running = false;
    this.cancel();
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
  }

  async loop() {
    let last = 0, pictureUsed = -1, newPicture = now(), problems = 0;
    this.pictures = 0;
    const counts = "requestVideoFrameCallback" in this.video;
    const count = () => { this.pictures++; if (this.running) this.video.requestVideoFrameCallback(count); };
    if (counts) this.video.requestVideoFrameCallback(count);
    while (this.running) {
      await new Promise(requestAnimationFrame);
      const t = now();
      if (t - last < 1 / 15 - 0.005 || !this.video.videoWidth) continue;
      // A frozen picture would look like a steady pupil, which means "no".
      const picture = counts ? this.pictures : this.video.currentTime;
      if (picture === pictureUsed) {
        if (t - newPicture > 0.5 && this.video.paused) this.video.play().catch(() => {});
        if (t - newPicture > 1.5 && !document.hidden) { newPicture = t; this.video.play().catch(() => {}); this.onHelp(CAMERA_FROZE); }
        continue;
      }
      pictureUsed = picture;
      last = newPicture = t;
      try {
        this.eye = await this.measureFrame(t);
        problems = 0;
      } catch (e) {
        console.error(e);
        if (++problems === 10 && this.running) this.onLost(`The camera picture couldn't be read. ${e.message}`);
        continue;
      }
      this.times = this.times.filter(s => s > t - 2).concat(t);
      if (this.running) this.onFrame(t);
    }
  }

  // The part of the camera picture in use: all of it, or the middle if the camera can't zoom.
  view() {
    const { videoWidth, videoHeight } = this.video, w = Math.round(videoWidth / this.crop), h = Math.round(videoHeight / this.crop);
    return { left: Math.round((videoWidth - w) / 2), top: Math.round((videoHeight - h) / 2), w, h };
  }

  measureFrame(t) {
    const { video, piece, piecePen, tiny, tinyPen, tracker } = this, { left, top, w, h } = this.view();
    if (tiny.width !== SEARCH_WIDTH || tiny.height !== Math.round(h * SEARCH_WIDTH / w)) {
      tiny.width = SEARCH_WIDTH; tiny.height = Math.round(h * SEARCH_WIDTH / w);
    }
    this.dotPen.drawImage(video, left, top, w, h, 0, 0, 16, 16);
    const pixels = this.dotPen.getImageData(0, 0, 16, 16).data;
    this.light = this.light.filter(p => p[0] > t - 10);
    this.light.push([t, pixels.reduce((sum, v, i) => i % 4 === 3 ? sum : sum + v, 0)]);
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
    return {
      found: !!last,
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

  // ---- One answer ----

  // Waits for something, unless this answer is dropped meanwhile.
  async unlessDropped(promise) {
    const turn = this.turn;
    const result = await Promise.race([promise, new Promise(done => { this.wake = done; })]);
    if (turn !== this.turn) throw CHANGED;
    return result;
  }

  // Says something, waits for the rest, plays the tone and watches the answer.
  // Gives back when the tone played. If they can't have heard it, it pauses.
  async watch(text) {
    this.turn++;
    const began = now();
    this.phase = "Looking far";
    this.toneAt = null;
    const heard = await this.unlessDropped(this.voice.say(text));
    if (!heard) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    const rested = Math.max(this.lastAnswer, began) + REST_SECONDS;
    await this.unlessDropped(wait(Math.max(0.6, rested - now())));
    await this.unlessDropped(this.voice.wake());
    if (!this.voice.canPlay()) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    this.voice.tone(ANSWER_TONE);
    this.toneAt = now();
    this.phase = "Answer now";
    await this.unlessDropped(wait(SHAPE.answer_seconds));
    this.voice.tone(LOW_TONE);
    this.lastAnswer = now();
    return this.toneAt;
  }

  // Used by Conversation. After a pause it gives back "paused".
  async ask(text, fact, stopped) {
    try {
      const tone = await this.watch(text);
      const answer = this.lightChanged(tone) ? { label: "unsure", chance: null, why: LIGHT_CHANGED } : this.tracker.answer(tone, this.model);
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
    const tone = await this.watch(text);
    const trace = choosePupils(this.tracker.found).filter(p => p.t > tone - 2);
    return { row: this.lightChanged(tone) ? null : makeFeatures(trace, tone, SHAPE), trace: trace.map(p => ({ t: +(p.t - tone).toFixed(3), ratio: p.ratio })) };
  }

  pause() {
    if (this.resumed) return;
    this.resumed = new Promise(done => { this.resume = () => { this.resumed = null; done(); }; });
    this.dropAnswer();
  }
  // Without the low tone, someone interrupted mid-answer would keep looking at
  // the dot, and the next answer would have nothing to compare with.
  dropAnswer() { this.turn++; if (this.wake) this.wake(); this.voice.hush(); this.voice.tone(LOW_TONE); this.lastAnswer = now(); }
  cancel() { this.dropAnswer(); const go = this.resume; this.resumed = null; if (go) go(); }

  redraw() {}
  explain(why) { return why === LIGHT_CHANGED ? "The light changed, and light moves the pupil too. Keep the room steady." : why === "the change was not clear" ? "The pupil change was too small to call." : "They blinked or the pupil was hidden for too long."; }
  async breather() { await Promise.all([wait(1.6), this.voice.say("I couldn't tell. I'll ask again.")]); await this.resumed; }
  async needsHelp(why) { this.onHelp(why); await this.resumed; }
}

// Connects the camera to the caregiver's screens.
class LiveApp {
  constructor(box, voice) {
    this.voice = voice;
    this.screen = new Screen(box, {
      demo: () => { location.hash = ""; },
      camera: () => this.startCamera(),
      aim: () => { this.alone = false; this.aim(); },
      learn: () => this.learn(),
      begin: () => this.begin(),
      restart: () => this.begin(),
      pause: () => this.pause(),
      resume: () => this.resume(),
      again: () => { this.tapped(); sayFinal(voice, this.screen, this.said); },
      save: () => this.save(),
    });
    document.addEventListener("visibilitychange", () => {
      if (!this.eye || !this.eye.running) return;
      if (document.hidden) { this.pause("The screen was turned off or the app was left."); this.voice.forget(); }
      else { this.eye.keepAwake(); $("video").play().catch(() => {}); }
    });
  }

  open() { this.close(); this.screen.show("intro"); }
  close() {
    if (this.talk) this.talk.stop();
    if (this.eye) this.eye.close();
    this.talk = this.eye = null;
  }

  // iPhones only allow sound and a screen that stays on right after a tap.
  tapped() { this.voice.unlock(); this.eye.keepAwake(); }

  async startCamera() {
    if (this.starting) return;
    this.voice.unlock();
    this.starting = true;
    this.alone = this.screen.find("alone").checked;
    const problem = this.screen.find("problem");
    problem.textContent = "Starting the camera…";
    problem.scrollIntoView({ block: "center" });
    const eye = new CameraEye(this.voice);
    eye.keepAwake();                    // right after the tap, before the camera question
    eye.model = this.model || null;     // the phone stopped the camera: keep what practice taught
    this.model = null;
    eye.onFrame = t => { if (this.eye === eye) this.everyFrame(t); };
    eye.onHelp = why => { if (this.eye === eye) this.pause(why); };
    eye.onLost = why => { if (this.eye === eye) { const model = eye.model; this.open(); this.model = model; this.screen.find("problem").textContent = why; } };
    try {
      await eye.open();
    } catch (e) {
      eye.close();
      problem.textContent = e.name === "NotAllowedError" ? "The camera is blocked. Allow it for this page in the browser's settings, then try again." : e.name === "NotFoundError" ? "No camera found. Open this page on a phone, or go back to the demo." : `The camera didn't start. ${e.message}`;
      return;
    } finally { this.starting = false; }
    if (location.hash !== "#camera") return eye.close();   // they left while it was starting
    this.eye = eye;
    this.aim();
  }

  everyFrame(t) {
    const { eye, screen } = this;
    if (screen.name === "aim") {
      eye.drawView(screen.find("view"));
      if (t - (this.checkedAt || 0) < 0.5) return;
      this.checkedAt = t;
      const h = eye.health(), checks = [
        [h.found, "Eye found", "Looking for an eye. Center one eye in the picture."],
        [h.width >= NEEDED_WIDTH, "Close enough", "Move the phone closer."],
        [h.clear, "Pupil is clear", h.enough ? "Can't see the pupil well. Move the lamp or cover reflections." : "Checking the pupil. Hold still."],
      ];
      if (this.alone) this.guide(t, checks.find(([ok]) => !ok));
      if (h.speed < 8) checks.push([false, "", "This phone is running slowly, so answers may be less reliable."]);
      if (!eye.tracker.network) checks.push([false, "", "The eye model didn't load, so a weaker method is in use. Close this tab and open it again."]);
      screen.find("facts").textContent = h.facts;
      const html = checks.map(([ok, good, bad]) => `<div class="${ok ? "ok" : ""}">${ok ? good : bad}</div>`).join("");
      if (html !== this.checksShown || !screen.find("checks").innerHTML) screen.find("checks").innerHTML = this.checksShown = html;
    } else if (screen.find("line") && screen.name !== "unsure") {
      if (eye.tracker.count % 3) return;                    // drawing is slow, so not every frame
      const start = eye.toneAt === null ? t - 2 : eye.toneAt - 2;
      screen.drawTrace(eye.tracker.recent(8), start, start + 7, eye.phase);
    }
  }

  // For someone doing this alone, who can't see the screen: says what to fix,
  // then starts practice once everything has been fine for 3 seconds.
  guide(t, problem) {
    const text = problem ? problem[2] : "";
    if (text !== this.guiding) { this.guiding = text; this.guidingSince = t; this.guideAgain = 0; }
    if (t - this.guidingSince < (text ? 2 : 3) || t < this.guideAgain) return;
    this.guideAgain = t + (text ? 9 : Infinity);
    if (text) { this.voice.say(text); return; }
    const mine = this.countdown = {};
    this.voice.say("I can see your pupil. Keep your head still. Look at the wall. Practice starts now. After each high tone, do what I said, until the low tone.").then(() => {
      if (mine === this.countdown && this.alone && this.screen.name === "aim") this.learn();
    });
  }

  aim(note) {
    this.countdown = null;
    if (this.learning) { this.learning = false; this.eye.cancel(); }
    if (note && this.alone) { this.alone = false; this.voice.say(note); }
    this.screen.show("aim", { learned: !!(this.talk || this.eye.model), note });
  }

  async learn() {
    this.tapped();
    if (this.talk) { this.talk.stop(); this.talk = null; }
    this.countdown = null;
    const { eye } = this, mine = this.learning = {};
    const todo = [], rows = [], labels = [], traces = [];
    let missed = 0, of = 0, result = null;
    const addRound = () => {
      for (let i = 0; i < PRACTICE.EACH; i++) todo.push(1, 0);
      todo.sort(() => Math.random() - 0.5);
      of += todo.length;
    };
    addRound();
    try {
      while (todo.length) {
        const yes = todo.shift();
        const text = yes ? "At the tone, look at the dot." : "At the tone, keep looking at the wall.";
        this.screen.show("practice", { text, done: rows.length, of });
        const { row, trace } = await eye.example(text);
        if (mine !== this.learning) return;
        if (row) {
          rows.push(row); labels.push(yes); traces.push(trace);
          if (todo.length) continue;
          result = learnEye(rows, labels, predict);
          if (!result.more) break;
          addRound();
          this.screen.show("practice", { text: "Almost clear. A few more, to be sure.", done: rows.length, of });
          await eye.unlessDropped(this.voice.say("Almost clear. Let's do a few more, to be sure."));
          continue;
        }
        todo.push(yes);                                     // blinks or a light change: try this one again later
        if (++missed === 5) return this.aim("Too many practice answers were spoiled by blinks, glare or changing light. Fix that, then start again.");
      }
    } catch (e) { if (e !== CHANGED) throw e; return; }
    this.learning = false;
    this.practiceData = { made: new Date().toISOString(), features: "relative pupil change: early, middle, late, smallest", labels, rows, traces, camera: eye.health().facts, network: !!eye.tracker.network, right: result.right, of: result.of, gap: result.gap };
    if (!result.works) this.refused = (this.refused || 0) + 1;
    eye.model = result.works ? result.model : null;
    if (this.alone) this.voice.say(result.works ? "Practice is done. It can read your eye." : "Practice is done. It can't read your eye yet. Look at the screen.");
    this.alone = false;       // from here on, they can read the screen
    this.screen.show("learned", { ...result, last: this.refused >= PRACTICE.TRIES });
  }

  async begin() {
    this.tapped();
    if (this.talk) this.talk.stop();
    const talk = this.talk = new Conversation(this.eye, this.screen, this.voice, true);
    try { this.said = await talk.run(); if (this.talk === talk) this.talk = null; }
    catch (e) { if (e !== STOPPED) throw e; }
  }

  pause(why) {
    if (this.learning) { this.alone = false; this.aim(why); this.voice.say("Practice stopped. I need help from your caregiver."); return; }
    if (this.screen.name === "aim" && why === CAMERA_FROZE) {
      this.screen.find("checks").innerHTML = this.checksShown = "<div>The camera picture is frozen. Wait a few seconds. If it stays frozen, reload the page.</div>";
      return;
    }
    if (!this.talk || this.eye.resumed) return;
    this.eye.pause();
    this.screen.show("paused", { why });
    this.voice.say(why ? "Paused. I need help from your caregiver." : "Paused. You can rest.");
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
    link.download = "pupil-practice.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 300000);
  }
}
