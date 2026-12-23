// Starts the page and connects the buttons. The address decides what shows:
// nothing for the demo, #camera for a real eye.

(() => {
  const voice = new Voice();

  // ---- The demo ----
  const demoScreen = new Screen($("demo-screen"), {
    again: () => voice.unlock() && voice.say($("heard").textContent),
    restart: () => startDemo(),
  });
  let eye = null, talk = null;

  async function startDemo(auto = false) {
    if (talk) talk.stop();
    const signal = $("signal").value, words = DEMO_WORDS[signal];
    eye = new DemoEye(demoScreen, voice, signal);
    $("title").textContent = words.title;
    $("about").textContent = words.about;
    for (const [id, [what, means]] of [["near", words.yes], ["far", words.no]]) { $(id).querySelector("strong").textContent = what; $(id).querySelector("span").textContent = means; }
    $("drawn-eye").setAttribute("aria-label", words.eye);
    $("seconds").textContent = words.time;
    $("scene").style.display = signal === "pupil" ? "" : "none";
    setAuto(auto);
    const mine = talk = new Conversation(eye, demoScreen, voice, false);
    try {
      const sentence = await mine.run();
      setAuto(false);
      eye.enable(false);
      $("heard-lead").textContent = sentence ? "The phone says for you" : "The phone says";
      $("heard").textContent = sentence || "I couldn't find it.";
      $("eye-note").textContent = sentence === SENTENCES[$("thought").value].say ? "That is what you were thinking." : "";
      if (mine === talk) talk = null;
    } catch (e) { if (e !== STOPPED) throw e; }
  }
  function setAuto(on) { if (eye) eye.auto = on; $("auto").textContent = on ? "Pause" : "Answer for me"; }

  $("thought").innerHTML = SENTENCES.map((s, i) => `<option value="${i}">${safe(s.say)}</option>`).join("");
  $("thought").value = SENTENCES.findIndex(s => s.say.startsWith("I'm cold"));
  $("thought").onchange = $("misread").onchange = $("signal").onchange = () => startDemo(eye.auto);
  $("sound").onchange = () => {
    voice.unlock();
    $("heard").setAttribute("aria-live", $("sound").checked ? "off" : "polite");
    if (!$("sound").checked) voice.hush(); else if (talk && !eye.busy) voice.say($("heard").textContent);
  };
  $("near").onclick = () => { voice.unlock(); eye.answer(true); };
  $("far").onclick = () => { voice.unlock(); eye.answer(false); };
  $("auto").onclick = () => {
    voice.unlock();
    if (!talk) return startDemo(true);
    setAuto(!eye.auto);
    if (eye.auto && !eye.busy) eye.playAlong(eye.turn, Promise.resolve());
    else if (!eye.auto && !eye.busy) eye.enable(true);
  };

  // ---- A real eye ----
  const live = new LiveApp($("live-screen"), voice);

  function route() {
    const camera = location.hash === "#camera";
    $("demo").hidden = camera;
    $("live").hidden = !camera;
    if (talk) { talk.stop(); talk = null; }
    if (camera) live.open(); else { live.close(); startDemo(); }
  }
  addEventListener("hashchange", route);
  route();
})();
