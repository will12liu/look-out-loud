// Speaks out loud and plays the answer tones.

const $ = id => document.getElementById(id);
const wait = seconds => new Promise(done => setTimeout(done, seconds * 1000));

class Voice {
  // muted: nothing is heard, and the words on the screen get time to be read instead.
  constructor() { this.muted = false; this.audio = null; this.primed = false; this.stuck = false; }

  // iPhones only allow sound after a tap, so call this first thing in a button.
  // Call it again after a break too: a phone call or lock screen stops the sound.
  unlock() {
    if (this.muted) return Promise.resolve();
    if (navigator.audioSession) navigator.audioSession.type = "playback";   // aims to play in silent mode too
    if (this.stuck) this.forget();
    if (!this.audio) this.audio = new AudioContext();
    if (window.speechSynthesis && !this.primed) { this.primed = true; speechSynthesis.speak(new SpeechSynthesisUtterance(" ")); }
    return this.audio.resume().catch(() => {});
  }

  // Finishes when the sentence has been spoken. Gives back whether it was.
  async say(text) {
    if (this.muted) { await wait(Math.min(7, 0.8 + text.split(" ").length * 0.28)); return true; }
    if (!window.speechSynthesis) return false;
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "en-US";
    speech.rate = 0.95;
    this.speech = speech;             // kept, or some browsers forget it halfway
    let started = false;
    speech.onstart = () => { started = true; };
    const ended = new Promise(done => { speech.onend = () => done(true); speech.onerror = () => done(false); });
    speechSynthesis.speak(speech);
    // Some browsers never say they finished, so stop waiting after a while.
    // If nothing has started after 6 seconds, nothing will.
    const silent = new Promise(done => setTimeout(() => { if (!started && !speechSynthesis.speaking) done(false); }, 6000));
    return Promise.race([ended, silent, wait(2 + text.length * 0.12).then(() => started)]);
  }

  // After Safari was left or the phone locked, the old sound can say it is running
  // but stay silent. Throw it away: the next tap makes a new one.
  forget() { if (this.audio) this.audio.close().catch(() => {}); this.audio = null; this.stuck = false; }

  // A short interruption can stop the sound. Try to get it back before giving up.
  // Sound can say it is running while its clock stands still, so check the clock too.
  // Gives back whether tones can be heard.
  async wake() {
    if (this.muted) return true;
    const { audio } = this;
    if (!audio) return false;
    if (audio.state !== "running") await Promise.race([audio.resume().catch(() => {}), wait(0.5)]);
    const before = audio.currentTime;
    await wait(0.2);
    if (audio === this.audio) this.stuck = audio.state === "running" && audio.currentTime === before;
    return this.canPlay();
  }

  canPlay() { return this.muted || !!this.audio && this.audio.state === "running" && !this.stuck; }

  hush() { if (window.speechSynthesis) speechSynthesis.cancel(); }

  // Three beeps, unlike the answer tones: something is wrong and the phone couldn't say it.
  // Without sound they would pile up, and all play at once when it comes back.
  async alert() { if (await this.wake()) for (const s of [0, 0.4, 0.8]) this.tone(800, s); }

  tone(hz, delay = 0) {
    if (!this.audio || this.muted) return;
    const tone = this.audio.createOscillator(), volume = this.audio.createGain();
    volume.gain.value = 0.3;
    tone.frequency.value = hz;
    tone.connect(volume).connect(this.audio.destination);
    tone.start(this.audio.currentTime + delay);
    tone.stop(this.audio.currentTime + delay + 0.3);
  }
}
