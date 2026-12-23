// Starts the page and connects the buttons. The address decides what shows:
// nothing for the demo, #camera for a real eye.

(() => {
  const voice = new Voice();

  // ---- The demo ----
  const demoScreen = new Screen($("demo-screen"), {
    again: () => voice.unlock() && voice.say($("heard").textContent),
    restart: () => startDemo(),
  });
  let eye = null, talk = null, redrawList = () => {};

  // The list of all the sentences follows the caregiver's screen. Once one is spoken, only that one is left.
  function drawList(name, values) {
    const chance = (s, k) => name !== "spoken" ? talk.guesser.chances[k] : s.say === values.text ? 1 : 0;
    const left = drawNarrowing($("narrowing"), SENTENCES.map((s, k) => ({ say: s.say, chance: chance(s, k) })), SENTENCES[$("thought").value].say);
    $("to-list").textContent = `${left} of ${SENTENCES.length} likely. See the list`;
  }
  demoScreen.onShow = (name, values) => { redrawList = () => drawList(name, values); redrawList(); };
  addEventListener("resize", () => talk && redrawList());
  $("to-list").onclick = () => $("narrowing").scrollIntoView({ behavior: "smooth" });

  async function startDemo(auto = false) {
    if (talk) talk.stop();
    eye = new DemoEye(demoScreen, voice);
    setAuto(auto);
    $("demo").classList.remove("said");
    const mine = talk = new Conversation(eye, demoScreen, voice, false);
    try {
      const sentence = await mine.run();
      setAuto(false);
      eye.enable(false);
      eye.setPupil(REST_SIZE);
      $("scene").setAttribute("class", "far");
      $("heard-lead").textContent = sentence ? "The phone says it for you, out loud" : "The phone says";
      $("heard").textContent = sentence || "I couldn't find it.";
      $("eye-note").textContent = sentence === SENTENCES[$("thought").value].say ? "That is what you wanted to say." : "";
      $("demo").classList.toggle("said", !!sentence);      // the page turns yellow and the sentence fills it
      if (sentence) $("heard").scrollIntoView({ block: "nearest" });
      if (mine === talk) talk = null;
    } catch (e) { if (e !== STOPPED) throw e; }
  }
  function setAuto(on) { if (eye) eye.auto = on; $("auto").textContent = on ? "Pause" : "Answer for me"; }

  $("thought").innerHTML = SENTENCES.map((s, i) => `<option value="${i}">${safe(s.say)}</option>`).join("");
  $("thought").value = SENTENCES.findIndex(s => s.say.startsWith("I'm cold"));
  $("thought").onchange = $("misread").onchange = () => startDemo(eye.auto);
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
    $("demo").hidden = $("narrowing").hidden = camera;
    $("live").hidden = !camera;
    if (talk) { talk.stop(); talk = null; }
    if (camera) live.open(); else { live.close(); startDemo(); }
  }
  addEventListener("hashchange", route);
  route();
})();
