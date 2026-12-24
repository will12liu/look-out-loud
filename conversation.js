// The conversation: ask, narrow down, check three times, speak.
//
// "eye" is anything with  await eye.ask(text)  that gives back
// {label: "yes" | "no" | "unsure" | "paused", chance, why}. The demo and the camera each
// have one, so both run exactly this code.

const TOO_MANY_UNSURE = 3;    // in a row, then stop and suggest checking the camera

class Conversation {
  constructor(eye, screen, voice, live) {
    Object.assign(this, { eye, screen, voice, live });
    this.guesser = new Guesser(SENTENCES, QUESTIONS, fits);
    this.answers = 0;
    this.alarm = "";              // a yes to an alarm question: the caregiver should look now
    this.stopped = false;
  }

  // Ends the conversation: whatever it was waiting for is thrown away.
  stop() { this.stopped = true; this.eye.cancel(); this.voice.hush(); }

  // Asks until there is a clear yes or no. Gives back the chance of yes.
  // afterBreak decides what happens when the caregiver paused: ask again, or throw.
  async clearAnswer(screenName, values, fact, afterBreak = () => {}) {
    for (let unsure = 0; ;) {
      this.screen.show(screenName, { ...values, number: this.answers + 1, live: this.live, alarm: this.alarm });
      const answer = await this.eye.ask(values.text, fact, () => this.stopped);
      if (this.stopped) throw STOPPED;
      if (answer.label === "paused") { afterBreak(); continue; }
      if (answer.label !== "unsure") { this.answers++; return answer; }
      unsure++;
      if (unsure === TOO_MANY_UNSURE) {
        await this.eye.needsHelp("The last three answers couldn't be read. They may be tired, or the phone may have moved.");
        if (this.stopped) throw STOPPED;
        unsure = 0;
        afterBreak();
      } else {
        this.screen.show("unsure", { number: this.answers + 1, live: this.live, alarm: this.alarm, why: this.eye.explain(answer.why) });
        this.eye.redraw();
        const paused = await this.eye.breather();
        if (this.stopped) throw STOPPED;
        if (paused) afterBreak();
      }
    }
  }

  // Yes, then no, then yes. It starts and ends with a yes, because doing
  // nothing looks like a no, and doing nothing must never make it speak.
  async confirmed(best) {
    const steps = [
      { text: `Should I say: ${SENTENCES[best].say} Yes, or no?`, want: "yes", fact: k => k === best },
      { text: "Did I get it wrong?", want: "no", fact: k => k !== best },
      { text: "Should I say it now?", want: "yes", fact: k => k === best },
    ];
    for (;;) {
      try {
        for (const [i, step] of steps.entries()) {
          const values = { text: step.text, step: i, sentence: SENTENCES[best].say };
          const answer = await this.clearAnswer("check", values, step.fact, () => { throw FROM_THE_TOP; });
          if (answer.label !== step.want) return false;
        }
        return true;
      } catch (e) { if (e !== FROM_THE_TOP) throw e; }    // after a break, old answers don't count
    }
  }

  // Gives back the sentence that was spoken, or null.
  async run() {
    const g = this.guesser;
    while (!g.stuck()) {
      if (!g.ready()) {
        const q = g.nextQuestion();
        const answer = await this.clearAnswer("question", { text: QUESTIONS[q].ask, top: g.top(4), again: g.asked.includes(q) }, k => fits(QUESTIONS[q], SENTENCES[k]));
        g.hear(q, answer.chance);
        if (QUESTIONS[q].alarm && answer.label === "yes") this.alarm = QUESTIONS[q].alarm;
        continue;
      }
      const best = g.best(), sentence = SENTENCES[best].say;
      if (!await this.confirmed(best)) { g.reject(best); continue; }
      this.screen.show("spoken", { text: sentence, answers: this.answers, misreads: this.eye.misreads, alarm: this.alarm });
      sayFinal(this.voice, this.screen, sentence);
      return sentence;
    }
    this.screen.show("notFound", { alarm: this.alarm });
    this.voice.say("I couldn't find it. I haven't said anything for you. We can rest, or try again.");
    return null;
  }
}
async function sayFinal(voice, screen, text) {
  const note = screen.find("silent"), saying = voice.say(text), mine = voice.speech;
  note.textContent = voice.muted ? "Sound is off, so this is only on the screen." : "";
  if (!await saying && mine === voice.speech && screen.box.id === "live-screen") note.textContent = "The phone couldn't say it. Read it out yourself, or turn the sound up and tap Say it again.";
}
const STOPPED = new Error("stopped"), FROM_THE_TOP = new Error("check again from the start");
