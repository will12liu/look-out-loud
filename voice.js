// Speaks out loud and plays the answer tones.

const $ = id => document.getElementById(id);
const wait = seconds => new Promise(done => setTimeout(done, seconds * 1000));

class Voice {
  constructor() { this.audio = null; this.primed = false; }

  // iPhones only allow sound after a tap, so call this first thing in a button.
  // Call it again after a break too: a phone call or lock screen stops the sound.
  unlock() {
    if (navigator.audioSession) navigator.audioSession.type = "playback";   // aims to play in silent mode too
    if (!this.audio) this.audio = new AudioContext();
    if (window.speechSynthesis && !this.primed) { this.primed = true; speechSynthesis.speak(new SpeechSynthesisUtterance(" ")); }
    return this.audio.resume().catch(() => {});
  }

  // Finishes when the sentence has been spoken. Gives back whether it was.
  async say(text) {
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
    return Promise.race([ended, wait(2 + text.length * 0.12).then(() => started)]);
  }

  // After Safari was left or the phone locked, the old sound can say it is running
  // but stay silent. Throw it away: the next tap makes a new one.
  forget() { if (this.audio) this.audio.close().catch(() => {}); this.audio = null; }

  // A short interruption can stop the sound. Try to get it back before giving up.
  async wake() { if (this.audio && !this.canPlay()) await Promise.race([this.audio.resume().catch(() => {}), wait(0.5)]); }

  canPlay() { return !!this.audio && this.audio.state === "running"; }

  hush() { if (window.speechSynthesis) speechSynthesis.cancel(); }

  tone(hz) {
    if (!this.audio) return;
    const tone = this.audio.createOscillator(), volume = this.audio.createGain();
    volume.gain.value = 0.3;
    tone.frequency.value = hz;
    tone.connect(volume).connect(this.audio.destination);
    tone.start();
    tone.stop(this.audio.currentTime + 0.3);
  }
}
