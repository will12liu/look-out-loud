// The real thing: films one eye, measures the pupil and asks the questions.

const REST_SECONDS = 6;     // looking far before each answer, same as the training sessions
const LOW_TONE = 500;       // the answer was read, relax
const ANSWER_TONE = 1150;   // answer now
const ZOOM = 2;
const NEEDED_WIDTH = 50;    // the iris must be this many pixels wide
// On a computer, the iPhone can be the camera (Apple calls it Continuity Camera).
// The computer's screen shows the questions and is also the far thing to look at.
const LIGHT_LIMIT = 0.12;   // if the picture gets this much brighter or darker, the answer isn't used
const LIGHT_CHANGED = "the light changed";
const MODEL_SECONDS = 90;   // stop waiting for the eye model after this long
let eyeModel = null, faceFinder = null;        // loaded once, then kept for the next start
const NOT_PHONE = /facetime|built-in|macbook|integrated/i;     // a computer's own camera
// The iPhone's camera carries the phone's own name, which can be anything ("// Camera"). So: not the computer's own, not the
// view of the desk, not made by a program. Browsers put numbers like (046d:0825) behind the names of USB cameras.
const findPhone = cameras => {
  const others = cameras.filter(d => d.label && !NOT_PHONE.test(d.label) && !/desk view|virtual|obs|snap camera/i.test(d.label));
  return others.find(d => /iphone/i.test(d.label)) || others.find(d => !/\([0-9a-f]{4}:[0-9a-f]{4}\)/i.test(d.label)) || others[0];
};
const listCameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
const now = () => performance.now() / 1000;
const CHANGED = new Error("paused or stopped while waiting");
const TOO_DARK = 90;        // the skin and the white of the eye should be at least this bright, from 0 to 255
const SOUND_STOPPED = "The phone's sound stopped, so they can't hear the questions. Turn the volume up, turn off silent mode, then go on.";
const CAMERA_FROZE = "The camera picture froze. If it stays frozen, reload the page.";
const SPOILED = "Too many practice answers were spoiled by blinks, glare or changing light. Fix that, then start again.";
const FIND_EYE = COMPUTER ? "I can't see a face. Get both eyes in the picture." : "I can't see an eye. Point the back camera at one eye, about 35 centimeters away.";
const SMALL_PUPIL = 0.28;   // resting pupil, as a share of the iris. Below this it is probably too bright, and there is little left to shrink
const TOO_BRIGHT = "Your pupil is already very small. It's probably too bright here. Go indoors, away from windows. Or press Start practice to try anyway.";
const TURN_ON = "It's too dark to read the pupil. Turn on a lamp.";
const SLEEPY = COMPUTER ? "This computer may go to sleep. Keep it awake." : "This phone may lock itself. In Settings, set Auto-Lock to Never.";
// The same reasons, for someone alone who only hears them.
const OUT_LOUD = {
  [SOUND_STOPPED]: "The sound stopped.",
  [CAMERA_FROZE]: "The camera picture froze. If it stays frozen, reload the page.",
  [SPOILED]: "I missed too many answers. Blinks, glare or changing light can do that.",
};

// What practice and the lesson say on a computer.
const PEN = "When it takes off, look at the pen tip.", STAY = "Keep looking at the balloon.";
// Practice didn't work: what to change, the most likely cause first. near and far are how much the pupil shrank at each.
const whatToFix = (near, far, rest, seen) => [
  rest < SMALL_PUPIL && `It's probably too bright. Your pupil was already small, ${percent(rest)}% of the iris. Go indoors, away from windows.`,
  far > 0.07 && "Your pupil also shrank at the balloon. Don't look at the pen for those, and keep the light steady.",
  near < 0.1 && "Look hard at the pen tip until you see it sharply, and stay there until the balloon lands. It must be 15 cm from your eyes.",
  seen < 0.85 && `I lost your pupil ${percent(1 - seen)}% of the time. Turn so no light or window is mirrored in it.`,
].filter(Boolean).concat("Wait for the balloon to take off before you move your eyes.").slice(0, 3);

const LOOK = yes => `Look at ${yes ? "YES" : "NO"}.`;
// The same, for the two circles.
const whatToFixCircles = (swing, rest, seen) => [
  rest < SMALL_PUPIL && `It's probably too bright. Your pupil was already small, ${percent(rest)}% of the iris. Go indoors, away from windows.`,
  "Pick the circle it asks for, and look only at that one until it says done. Don't look back and forth.",
  seen < 0.85 && `I lost your pupil ${percent(1 - seen)}% of the time. Keep your head still, and turn so no lamp or window is mirrored in your eye.`,
  swing < 0.05 && "Turn this screen's brightness all the way up, sit closer, and make the room a little darker.",
].filter(Boolean).slice(0, 3);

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
    const get = (size, which = { facingMode: { ideal: "environment" } }) => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...which, ...size } });
    this.stream = await get(size).catch(e => {
      if (e.name === "NotAllowedError" || e.name === "NotFoundError") throw e;
      return get({ width: { ideal: 1920 }, height: { ideal: 1080 } });      // some cameras refuse 4K
    });
    if (COMPUTER) {
      // Their names are only known once the camera is allowed. Then switch to the iPhone, or the one picked last time.
      this.cameras = await listCameras();
      const wanted = this.cameras.find(d => d.label === localStorage.camera) || findPhone(this.cameras);
      if (wanted && wanted.label !== this.stream.getVideoTracks()[0].label) {
        this.stream.getTracks().forEach(t => t.stop());
        this.stream = await get(size, { deviceId: { exact: wanted.deviceId } });
      }
    }
    // Use the camera's own zoom if the browser has it. If not, crop the picture. A computer uses all of it, to see the face.
    this.crop = COMPUTER ? 1 : ZOOM;
    const track = this.stream.getVideoTracks()[0], can = track.getCapabilities ? track.getCapabilities() : {};
    this.phone = !NOT_PHONE.test(track.label);
    if (!COMPUTER && can.zoom && can.zoom.max >= ZOOM) {
      const check = () => { this.crop = Math.abs(track.getSettings().zoom - ZOOM) < 0.05 ? 1 : ZOOM; };   // some browsers ignore the request
      const zoomed = track.applyConstraints({ ...size, advanced: [{ zoom: ZOOM }] }).then(check, check);
      await Promise.race([zoomed, wait(3)]);           // or never answer it
    }
    this.lens = `${track.label || "unknown camera"}${can.focusDistance ? `, focus from ${can.focusDistance.min} m` : ""}`;
    track.addEventListener("ended", () => { if (this.running) this.onLost("The camera stopped. Start it again."); });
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
    if (COMPUTER && !faceFinder) await Promise.race([FaceFinder.load().then(f => { faceFinder = f; }, e => { this.faceError = e.message; }), wait(MODEL_SECONDS)]);
    this.faces = COMPUTER ? faceFinder : null;
    this.tracker.searches = !this.faces;
    this.facedAt = this.lookedAt = -99;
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
    if (this.faces) this.checkFace(t, { left, top, w, h });
    if (tracker.eye && COMPUTER) {                       // how bright the skin and the eye are
      const [x, y, r] = tracker.eye;
      this.dotPen.drawImage(video, left + x - 2 * r, top + y - 2 * r, 4 * r, 4 * r, 0, 0, 16, 16);
      const near = this.dotPen.getImageData(0, 0, 16, 16).data;
      this.eyeLight = Array.from({ length: 256 }, (_, i) => near[4 * i + 1]).sort((a, b) => a - b)[230];
    }
    return tracker.addFrame(getArea, w, h, t, small);
  }

  // The tracker is only told where to look by the face, and has to stay on one of its eyes.
  checkFace(t, area) {
    const { tracker } = this;
    if (t - this.lookedAt < (tracker.eye && tracker.lost < 2 ? FACE_EVERY : 0.15)) return;
    this.lookedAt = t;
    const eyes = this.faces.find(this.video, area), eye = eyes && chooseEye(eyes, tracker.eye);
    if (eye) {
      this.facedAt = t;
      if (!tracker.eye || tracker.lost > 1 || !isThatEye(tracker.eye, eye)) {
        if (tracker.eye && Math.hypot(tracker.eye[0] - eye[0], tracker.eye[1] - eye[1]) > eye[2]) tracker.found = tracker.found.filter(f => f.t < t - FACE_EVERY);    // those weren't of this eye
        tracker.eye = eye;
      }
    } else if (t - this.facedAt > (tracker.lost < 5 ? 4 * FACE_GONE : FACE_GONE)) tracker.eye = null;     // a pen can hide the face while the eye is still seen
  }

  // Light shrinks the pupil too, and that looks the same as a near look.
  // Compares each second of the answer with the 2 seconds before the tone.
  lightChanged(tone) {
    if (ways.circles) {                       // the circles take turns, so compare whole turns with each other
      const turn = 2 * CIRCLES.HALF, parts = Array.from({ length: CIRCLES.TURNS }, (_, i) => middle(this.light.filter(p => p[0] >= tone + i * turn && p[0] < tone + (i + 1) * turn).map(p => p[1])));
      return parts.some(p => Math.abs(p / parts[0] - 1) > LIGHT_LIMIT);
    }
    const brightness = (from, to) => middle(this.light.filter(p => p[0] - tone >= from && p[0] - tone < to).map(p => p[1]));
    const before = brightness(-2, 0.2);
    return [0.2, 1, 2, 3, 4].some(s => Math.abs(brightness(s, s + 1) / before - 1) > LIGHT_LIMIT);
  }

  // What the aiming screen needs to know.
  health() {
    // Raw readings over 5 seconds, so one blink or a slow phone isn't taken for glare.
    const recent = this.tracker.found.filter(f => f.t > now() - 5);
    const last = recent.filter(f => f.m && f.t > now() - 2).pop();      // so a blink doesn't look like a lost eye
    const share = recent.filter(f => f.m).length / recent.length, bright = this.eyeLight;
    const spot = this.faces && this.tracker.eye;                         // the face shows where the eye is, even if the pupil can't be read
    const width = last ? Math.round(2 * last.m.eye[2]) : spot ? Math.round(2 * spot[2]) : 0;
    return {
      found: !!last,
      eyeThere: !!last || !!spot,
      width,
      enough: recent.length >= 10,
      clear: this.wasClear = recent.length >= 10 && share > (this.wasClear ? 0.55 : 0.75),      // once it is good, small dips don't matter
      face: !this.faces || !!this.tracker.eye || now() - this.facedAt < FACE_GONE,
      dark: bright < TOO_DARK,
      speed: this.times.length / 2,
      facts: `${this.video.videoWidth} x ${this.video.videoHeight}, ${COMPUTER ? "" : this.crop === 1 ? "camera zoom, " : "no camera zoom, "}iris ${width} pixels, ${Math.round(this.times.length / 2)} pictures a second. ${this.lens}${this.modelError ? `. Model error: ${this.modelError}` : ""}${this.faceError ? `. Face finder error: ${this.faceError}` : ""}`,
    };
  }

  drawView(canvas) {
    const pen = canvas.getContext("2d"), side = canvas.width, { video } = this, { left, top, w, h } = this.view();
    pen.fillStyle = "#000"; pen.fillRect(0, 0, side, side);
    const spot = this.eye ? this.eye.eye : this.faces && this.tracker.eye;
    if (spot) this.shown = { eye: spot, at: now() };
    if (!this.shown || now() - this.shown.at > 1.5) {               // no eye: show everything, to help aim
      const s = side / Math.max(w, h);
      pen.drawImage(video, left, top, w, h, (side - w * s) / 2, (side - h * s) / 2, w * s, h * s);
      return;
    }
    const [x, y, r] = this.shown.eye, reach = r * 2;
    pen.drawImage(video, left + x - reach, top + y - reach, 2 * reach, 2 * reach, 0, 0, side, side);
    const trace = this.tracker.recent(1), latest = trace.length ? trace[trace.length - 1].ratio : null;
    pen.lineWidth = 3;
    if (this.eye) for (const [size, color] of [[1, "#a9c8ff"], [latest, "#ffc83d"]]) if (size) {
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
    this.toneAt = this.startsAt = null;
    let heard = await this.unlessDropped(this.voice.say(text));
    if (!heard) heard = await this.unlessDropped(this.voice.say(text));     // once more before giving up
    if (!heard) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    if (ways.circles) return this.watchCircles();
    const rested = Math.max(this.lastAnswer, began) + REST_SECONDS;
    this.startsAt = Math.max(rested, now() + 0.6);
    await this.unlessDropped(wait(Math.max(0.6, rested - now())));
    if (!await this.unlessDropped(this.voice.wake())) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    this.voice.tone(ANSWER_TONE);
    this.toneAt = now();
    this.phase = "Answer now";
    await this.unlessDropped(wait(SHAPE.answer_seconds));
    // If they can't hear the low tone, they may still be looking at the dot when the next one starts.
    if (!await this.unlessDropped(this.voice.wake())) { this.onHelp(SOUND_STOPPED); throw CHANGED; }
    this.voice.tone(LOW_TONE);
    this.lastAnswer = now();
    this.phase = "Done";
    return this.toneAt;
  }

  // The two circles take turns being bright. Gives back when they started.
  async watchCircles() {
    this.phase = "";
    await this.unlessDropped(wait(CIRCLES.SETTLE));
    this.voice.tone(ANSWER_TONE);
    this.yesFirst = Math.random() < 0.5;              // so slow drift of the pupil can't look like the same answer every time
    this.toneAt = now();
    this.phase = "Answer now";
    await this.unlessDropped(wait(answerSeconds() + 0.2));
    this.voice.tone(LOW_TONE);
    this.lastAnswer = now();
    this.phase = "Done";
    return this.toneAt;
  }

  // How bright the YES circle is right now, from 0 to 1.
  yesLight() {
    if (this.phase !== "Answer now") return 0.5;
    const light = firstLight(now() - this.toneAt);
    return this.yesFirst ? light : 1 - light;
  }

  // Used by Conversation. After a pause it gives back "paused".
  async ask(text, fact, stopped) {
    try {
      const tone = await this.watch(text);
      const answer = this.lightChanged(tone) ? { label: "unsure", chance: null, why: LIGHT_CHANGED } : ways.circles ? readCircles(swing(choosePupils(this.tracker.found), tone, this.yesFirst), this.model) : this.tracker.answer(tone, this.model);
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
    const trace = choosePupils(this.tracker.found).filter(p => p.t > tone - (ways.circles ? 0 : 2));
    await this.unlessDropped(wait(0.4));               // so the next words don't start over the low tone
    const light = this.lightChanged(tone), row = light ? null : ways.circles ? swing(trace, tone, this.yesFirst) : makeFeatures(trace, tone, SHAPE);
    const seen = trace.length ? trace.filter(p => p.ratio !== null).length / trace.length : 0;
    const why = row ? "" : trace.length < 15 ? "The camera sent almost no pictures. Keep this page in front." : light ? "The light on your face changed. Keep the lamp and the room steady." : `I could only see your pupil ${Math.round(100 * seen)}% of the time.${COMPUTER && !this.phone ? " This computer's own camera is usually too weak for that. Use an iPhone." : " Hold still, and keep the lamp's reflection off your pupil."}`;
    return { row, why, seen, rest: middle(trace.filter(p => p.ratio !== null && (ways.circles || p.t < tone + 0.2)).map(p => p.ratio)), trace: trace.map(p => ({ t: +(p.t - tone).toFixed(3), ratio: p.ratio })) };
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
  explain(why) { return why === LIGHT_CHANGED ? "The light changed, and light moves the pupil too. Keep the room steady." : why === "the change was not clear" ? ways.circles ? "Your pupil didn't clearly follow one circle. Look only at your answer until it says done." : "The pupil change was too small to call." : "They blinked or the pupil was hidden for too long."; }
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
    this.screen = new Screen(box, {
      demo: () => { location.hash = ""; },
      camera: () => this.startCamera(),
      aim: () => { this.alone = !!this.solo && this.screen.name === "learned"; this.aim(); },
      learn: () => this.learn(),
      way: () => { ways.circles = !ways.circles; localStorage.way = ways.circles ? "circles" : "pen"; this.taught = false; this.open(); },
      next: () => { if (this.next) this.next(); },
      skip: () => { this.taught = true; this.eye.cancel(); this.learn(true); },
      how: () => { this.taught = false; this.alone = !!this.solo; this.aim(); },
      cameras: () => this.restartCamera(),
      begin: () => this.ready(),
      restart: () => this.ready(),
      pause: () => this.pause(),
      resume: () => this.resume(),
      again: () => { this.tapped(); sayFinal(voice, this.screen, this.said); },
      save: () => this.save(),
    });
    const draw = () => {
      requestAnimationFrame(draw);
      if (this.eye && this.screen.box.querySelector("[data-circle]")) this.screen.drawCircles(this.eye.yesLight(), this.eye.phase, this.eye.eye || this.eye.tracker.lost < 15);
    };
    draw();
    // Any tap means someone is here, and it can bring the sound back.
    box.addEventListener("click", () => { this.telling = null; if (this.eye) this.voice.unlock(); }, true);
    document.addEventListener("visibilitychange", () => {
      if (!this.eye || !this.eye.running) return;
      if (document.hidden) { this.pause("The screen was turned off or the app was left."); this.voice.forget(); }
      else { this.eye.keepAwake(); $("video").play().catch(() => {}); }
    });
  }

  open() { this.close(); this.screen.show("intro", { alone: this.solo ?? COMPUTER, computer: COMPUTER, sound: this.sound }); }
  close() {
    if (this.talk) this.talk.stop();
    if (this.eye) this.eye.close();
    this.voice.hush();
    this.voice.muted = false;           // the demo has its own sound switch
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
    this.alone = this.solo = this.screen.find("alone").checked;
    if (COMPUTER) { this.sound = this.screen.find("sound").checked; this.voice.muted = !this.sound; }
    this.voice.unlock();
    const problem = text => { const line = this.screen.find("problem"); line.textContent = text; line.scrollIntoView({ block: "center" }); };
    problem("Starting the camera…");
    if (this.starting) return;            // they left and came back while it was starting
    this.starting = true;
    this.stops = 0;
    this.warned = false;
    if (this.alone) this.speak("Starting. If it asks, allow the camera. Then put the phone on the stand, with the back camera facing one eye.");
    const still = setInterval(() => { if (this.alone && !this.speaking && location.hash === "#camera") this.speak("Still starting. Please wait."); }, 10000);
    const eye = new CameraEye(this.voice);
    eye.keepAwake();                    // right after the tap, before the camera question
    eye.model = this.model || null;     // the phone stopped the camera: keep what practice taught
    eye.onFrame = t => { if (this.eye === eye) this.everyFrame(t); };
    eye.onHelp = why => { if (this.eye === eye) this.pause(why); };
    eye.onLost = why => { if (this.eye === eye) { const model = eye.model; this.open(); this.model = model; this.screen.find("problem").textContent = why; this.tell(why); } };
    try {
      await eye.open();
    } catch (e) {
      eye.close();
      const why = e.name === "NotAllowedError" ? `The camera is blocked. ${COMPUTER ? "Click the button at the left of the address bar and allow the camera." : "In Safari, tap the button at the left of the address bar. Tap Website Settings, then Camera, then Allow."} Then reload this page.` : ["NotFoundError", "OverconstrainedError"].includes(e.name) ? "No camera found. Open this page on a phone, or go back to the demo." : `The camera didn't start. ${e.message}`;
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
      const h = eye.health(), checks = [
        ...(COMPUTER ? [[h.face, "Face found", FIND_EYE], [!h.dark, "", TURN_ON]] : []),
        [h.eyeThere, "Eye found", COMPUTER ? "Looking for your eye. Hold still." : "Looking for an eye. Center one eye in the picture.", COMPUTER ? "Looking for your eye. Hold still." : FIND_EYE],
        [h.width >= NEEDED_WIDTH, "Close enough", COMPUTER ? "Move the camera closer to your eye." : "Move the phone closer."],
        [h.clear, "Pupil is clear", h.enough ? COMPUTER ? "I can't see the pupil. Open your eye wide, and move the lamp to the side." : "Can't see the pupil well. Move the lamp or cover reflections." : "Checking the pupil. Hold still."],
      ];
      if (COMPUTER && h.clear && middle(eye.tracker.recent(3).filter(p => p.ratio !== null).map(p => p.ratio)) < SMALL_PUPIL) checks.push([false, "", TOO_BRIGHT]);
      if (this.alone) {
        if (!this.voice.canPlay()) this.voice.wake();
        const more = [[this.voice.canPlay(), "", "The sound stopped. Tap the screen."], [eye.tracker.network, "", "The eye model didn't load. Reload the page."], [!eye.sleepy || this.warned, "", SLEEPY]];
        if (!COMPUTER || eye.phone) this.guide(t, [...more, ...checks].find(([ok]) => !ok));      // practice doesn't start by itself with a camera that can't work
      }
      if (eye.sleepy) checks.push([false, "", SLEEPY]);
      if (h.speed < 8) checks.push([false, "", "It is running slowly, so answers may be less reliable."]);
      if (!eye.tracker.network) checks.push([false, "", "The eye model didn't load, so a weaker method is in use. Close this tab and open it again."]);
      screen.find("facts").textContent = h.facts;
      const first = checks.findIndex(([ok]) => !ok);
      const html = checks.filter(([ok, good], i) => ok ? good : !COMPUTER || i === first)      // on a computer, one thing to fix at a time
        .map(([ok, good, bad]) => `<div class="${ok ? "ok" : ""}">${ok ? good : bad}</div>`).join("");
      if (html !== this.checksShown || !screen.find("checks").innerHTML) screen.find("checks").innerHTML = this.checksShown = html;
    } else if (screen.box.querySelector("[data-circle]")) {
      // Drawn in drawCircles, more often than there are camera pictures.
    } else if (screen.find("balloon")) {
      screen.drawBalloon(eye.phase, eye.startsAt === null ? null : eye.startsAt - t, eye.health().found);
    } else if (screen.find("line") && screen.name !== "unsure") {
      if (eye.tracker.count % 3) return;                    // drawing is slow, so not every frame
      const start = eye.toneAt === null ? t - 2 : eye.toneAt - 2;
      screen.drawTrace(eye.tracker.recent(8), start, start + 7, eye.phase);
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
    if (!text && this.screen.find("ready")) this.screen.find("ready").hidden = false;
    if (text === SLEEPY) this.warned = true;
    this.speak(text || (this.eye.model ? (ways.circles ? "I can see your pupil. Look at YES or NO to answer. Questions start now." : COMPUTER ? "I can see your pupil. When the balloon takes off, look at the pen tip for yes, or keep looking at the balloon for no. Questions start now." : "I can see your pupil. Look at the wall. After each high tone, look at the dot for yes, or keep looking at the wall for no. Questions start now.") : ways.circles ? "I can see your pupil. Keep your head still. It starts now." : COMPUTER ? "I can see your pupil. Keep your head still and look at the balloon. Practice takes about 3 minutes. It starts now." : "I can see your pupil. Keep your head still and look at the wall. After each high tone, do what I said. Stop at the low tone. Practice takes about 3 minutes. It starts now.")).then(heard => {
      this.guidedAt = now();
      // Only if they heard it, and the eye didn't get lost while it was talking.
      if (heard && !text && !this.guiding && this.alone && this.screen.name === "aim") this.eye.model ? this.begin() : this.learn();
    });
  }

  // On a computer: a list of its cameras.
  showCameras() {
    const { cameras, stream } = this.eye, list = this.screen.find("cameras");
    if (!cameras || !cameras.length) return;
    const using = stream.getVideoTracks()[0].label;
    list.innerHTML = cameras.map(d => `<option${d.label === using ? " selected" : ""}>${safe(d.label)}</option>`).join("");
    list.closest(".cameras").hidden = false;
    this.screen.find("no-iphone").hidden = this.eye.phone;
    this.screen.find("using").textContent = this.eye.phone ? `Using ${using}` : `Using ${using}, this computer's own camera. It usually can't see a dark pupil.`;
    list.onchange = () => { localStorage.camera = list.value; this.restartCamera(); };
    // Switches by itself when an iPhone shows up. Browsers don't always report that, so it also looks every 3 seconds.
    clearInterval(this.looking);
    this.looking = setInterval(() => this.camerasChanged(), 3000);
    navigator.mediaDevices.ondevicechange = () => this.camerasChanged();
  }

  async camerasChanged() {
    const { eye } = this, aiming = () => this.screen.name === "aim" && this.eye === eye && !this.starting;
    if (!eye || !aiming()) return;
    const cameras = await listCameras(), names = list => list.map(d => d.label).join("\n");
    if (!aiming() || names(cameras) === names(eye.cameras)) return;
    const isNew = findPhone(cameras) && !findPhone(eye.cameras);
    eye.cameras = cameras;
    if (isNew && !eye.phone) { delete localStorage.camera; this.restartCamera(); } else this.showCameras();
  }

  // Looks for cameras again, or changes to the one just picked.
  restartCamera() {
    const { alone } = this;
    this.solo = alone;
    this.open();
    this.startCamera();
  }

  aim(note) {
    if (this.learning) { this.learning = false; this.speaking = null; this.eye.cancel(); }
    this.guiding = this.guided = null;
    this.guidedAt = now();
    this.screen.show("aim", { learned: !!(this.talk || this.eye.model), note });
    this.showCameras();
  }

  // Practice can't go on. Someone alone hears why, and guide() starts it again when all is well.
  stopPractice(why) {
    this.aim(why);
    if (!this.alone) { this.speak("Practice stopped. I need help from your caregiver."); return; }
    if (++this.stops < 4) { this.speak(`Practice stopped. ${OUT_LOUD[why] || why}`); return; }
    this.alone = false;
    this.tell("Practice keeps stopping. Please look at the screen.");
  }

  // Waits until the words were read, or someone pressed Next.
  async lessonPage(values, seconds) {
    this.screen.show("lesson", values);
    const said = [values.title, ...values.lines].join(" ");
    await this.eye.unlessDropped(Promise.race([Promise.all([this.voice.say(said), wait(seconds)]), new Promise(done => { this.next = done; })]));
    this.voice.hush();
  }

  // Shows someone new what to do, and lets them try a yes and a no that don't count.
  async teach(mine) {
    const { eye } = this, stopped = () => mine !== this.learning;
    if (ways.circles) return this.teachCircles(stopped);
    await this.lessonPage({ title: "You answer with your pupil", ways: true, lines: ["You only move your eyes. Keep your head still."] }, 14);
    if (stopped()) return;
    await this.lessonPage({ title: "Wait for the balloon", lines: ["Always start by looking at the balloon.", "When it takes off, answer. Keep looking there until it lands, about 5 seconds.", "Then look at the balloon again."] }, 14);
    for (const yes of [1, 0]) {
      for (let tries = 1; !stopped(); tries++) {
        const text = yes ? PEN : STAY;
        this.screen.show("tryout", { text, yes });
        const { row, why, rest } = await eye.example(text);
        if (stopped()) return;
        const shrank = row ? Math.max(0, -row[1]) : 0, good = row && (predict(row, STARTER).chance > 0.5) === !!yes;
        const sizes = row && [rest, rest * (1 - shrank)], change = `Your pupil shrank ${percent(shrank)}%.`;
        if (good) {
          await this.lessonPage({ title: yes ? "That's a yes" : "That's a no", sizes, lines: [yes ? change : `${change} That is small enough to count as no.`] }, 6);
          break;
        }
        const stuck = tries % 3 === 0, lines = !row ? [why] : yes
          ? [`${change} That's too little for a yes.`, rest < SMALL_PUPIL ? "It was already very small, so it's probably too bright here. Go indoors, away from windows." : "Look hard at the pen tip, until you see it sharply, and stay there. It should be 15 cm from your eyes."]
          : [`${change} For a no it has to stay wide.`, "Keep your eyes on the balloon the whole time, also while it goes up. Don't look at the pen."];
        await this.lessonPage({ title: !row ? "I couldn't read that one" : "Not quite. Try again", sizes, lines, stuck }, stuck ? 1e6 : 9);
      }
    }
    if (stopped()) return;
    await this.lessonPage({ title: "Now the real practice", lines: [`${2 * PRACTICE.EACH} answers, just like those two. It tells you each time which one to do.`, "Wait for the balloon before you move your eyes."] }, 8);
    if (!stopped()) this.taught = true;
  }

  async teachCircles(stopped) {
    const { eye } = this;
    await this.lessonPage({ title: "Look at your answer. That's all.", ways: true, lines: ["You will see two circles, YES and NO. They slowly take turns being bright. The camera sees which one your pupil follows."] }, 15);
    if (stopped()) return;
    for (const yes of [1, 0]) {
      for (let tries = 1; !stopped(); tries++) {
        const text = LOOK(yes);
        this.screen.show("tryout", { text, yes });
        const { row, why, rest } = await eye.example(text);
        if (stopped()) return;
        // Nothing is known about this person yet, so this is only a first impression.
        const far = row ? howFar(row, circleStarter()) * (yes ? 1 : -1) : 0, size = row ? 200 * Math.hypot(...row) : 0;
        if (row && far > 0.3) {
          await this.lessonPage({ title: `I read ${yes ? "YES" : "NO"}`, lines: [`Your pupil followed the ${yes ? "YES" : "NO"} circle. It changed by ${size.toFixed(1)}% each time.`] }, 5);
          break;
        }
        const stuck = tries % 3 === 0;
        await this.lessonPage({ title: row ? "I couldn't tell yet" : "I couldn't see that one", stuck, lines: !row ? [why] : [rest < SMALL_PUPIL ? "Your pupil is already very small. It's probably too bright here. Go indoors, away from windows." : `Look only at the ${yes ? "YES" : "NO"} circle, the whole time, until it says done.`, "Sitting closer and a brighter screen help too."] }, stuck ? 1e6 : 8);
      }
    }
    if (stopped()) return;
    await this.lessonPage({ title: "Now the real practice", lines: [`${2 * PRACTICE.CIRCLES} answers, just like those two. It tells you which circle to look at.`] }, 6);
    if (!stopped()) this.taught = true;
  }

  // sure: skips the check, because it was just done.
  async learn(sure) {
    this.tapped();
    if (COMPUTER && !sure) {                       // practice would only miss every answer
      const h = this.eye.health(), problem = !h.face ? FIND_EYE : h.dark ? TURN_ON : !h.eyeThere ? "I can't find your eye yet." : h.width < NEEDED_WIDTH ? "The camera is too far from your eye." : !h.clear ? "I can't see your pupil well enough yet." : "";
      if (problem) { this.screen.find("not-yet").textContent = `Practice can't start yet. ${problem}${this.eye.phone ? "" : " This computer's own camera is usually too weak. Connect your iPhone."}`; this.screen.find("not-yet").hidden = false; return; }
    }
    if (this.talk) { this.talk.stop(); this.talk = null; }
    const { eye } = this, mine = this.learning = {};
    const todo = [], rows = [], labels = [], traces = [];
    const rests = [], shares = [];
    let missed = 0, unread = "", of = 0, result = null;
    const addRound = () => {
      for (let i = 0; i < (ways.circles ? PRACTICE.CIRCLES : PRACTICE.EACH); i++) todo.push(1, 0);
      todo.sort(() => Math.random() - 0.5);
      of += todo.length;
    };
    addRound();
    try {
      if (COMPUTER && !this.taught) { await this.teach(mine); if (mine !== this.learning) return; }
      while (todo.length) {
        const yes = todo.shift();
        const text = ways.circles ? LOOK(yes) : COMPUTER ? (yes ? PEN : STAY) : yes ? "At the tone, look at the dot." : "At the tone, keep looking at the wall.";
        this.screen.show("practice", { text, yes, done: rows.length, of });
        const { row, trace, why, rest, seen } = await eye.example(unread + text);
        if (mine !== this.learning) return;
        unread = row || COMPUTER ? "" : "I couldn't read that one. ";
        if (row) {
          rests.push(rest); shares.push(seen);
          rows.push(row); labels.push(yes); traces.push(trace);
          if (todo.length) continue;
          result = ways.circles ? learnCircles(rows, labels) : learnEye(rows, labels, predict);
          if (!result.more) break;
          addRound();
          this.screen.show("practice", { text: "Almost clear. A few more, to be sure.", done: rows.length, of });
          await eye.unlessDropped(this.voice.say("Almost clear. Let's do a few more, to be sure."));
          continue;
        }
        todo.push(yes);                                     // blinks or a light change: try this one again later
        if (++missed === (COMPUTER ? 3 : 5)) return this.stopPractice(COMPUTER ? `Practice stopped, because I missed 3 answers. ${why}` : SPOILED);
        if (COMPUTER) {                                     // never repeat one without saying why
          this.screen.show("missed", { why, done: rows.length, of });
          await eye.unlessDropped(this.voice.say(`I couldn't read that one. ${why}`));
          await eye.unlessDropped(wait(1));
        }
        for (let i = 0; !COMPUTER && i < 5 && this.alone && !eye.health().found; i++) {
          await eye.unlessDropped(this.speak(FIND_EYE));
          await eye.unlessDropped(wait(4));
        }
      }
    } catch (e) { if (e !== CHANGED) throw e; return; }
    this.learning = false;
    this.practiceData = { made: new Date().toISOString(), features: ways.circles ? "pupil swing in time with the YES circle, and a quarter turn later" : "relative pupil change: early, middle, late, smallest", labels, rows, traces, camera: eye.health().facts, network: !!eye.tracker.network, right: result.right, of: result.of, gap: result.gap };
    if (!result.works) this.refused = (this.refused || 0) + 1;
    eye.model = result.works ? result.model : null;
    if (this.alone) this.tell(result.works ? "Practice is done. It can read your eye. Look at the screen." : "Practice is done. It can't read your eye yet. Look at the screen.");
    this.alone = false;       // from here on, they can read the screen
    const shrank = want => Math.max(0, -middle(rows.filter((_, i) => labels[i] === want).map(r => r[1]))), near = shrank(1), far = shrank(0);
    const fixes = COMPUTER && !result.works ? ways.circles ? whatToFixCircles(result.swing, middle(rests), middle(shares)) : whatToFix(near, far, middle(rests), middle(shares)) : null;
    this.screen.show("learned", { ...result, near, far, fixes, last: this.refused >= PRACTICE.TRIES });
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
    link.download = "pupil-practice.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 300000);
  }
}
