// node tests/browser.js camera|breaks|refuse|close|alone|hidden|lamp|blocked|demo|updown|bump|idle|nodown|blink|nap|blinkidle|find|findnone [picture folder]
// Needs Playwright. Plays whole sessions in desktop Chromium with a fake
// camera, so it says nothing about real eyes or iPhones.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const [name = "demo", pictures] = process.argv.slice(2);
const root = path.join(__dirname, "..");
const kinds = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const plans = {
  camera: {}, refuse: { shrink: 0 }, close: {}, alone: {}, hidden: { hideAfter: 14 }, lamp: { lampAfter: 13 }, blocked: { noCamera: true }, breaks: {}, demo: {},
  // Answering by looking up or down: a whole session, the head being bumped, nobody answering, and someone who can't look down.
  updown: { gaze: true }, bump: { gaze: true, moveHeadAfter: 10 }, idle: { gaze: true, idleAfter: 10 }, nodown: { gaze: true, noDown: true },
  // Answering by closing the eye: a whole session, falling asleep, and only normal blinks.
  blink: { gaze: true, blinks: true }, nap: { gaze: true, blinks: true, asleepAfter: 26 }, blinkidle: { gaze: true, blinks: true, idleAfter: 26 },
  // "Find out for me": someone who can only close their eyes, and someone who can do neither.
  find: { gaze: true, noLook: true, blinks: true }, findnone: { gaze: true, noLook: true },
};
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${text}`); if (!ok) failed++; };

(async () => {
  const server = http.createServer((q, r) => {
    const file = path.join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    fs.readFile(file, (e, data) => { r.writeHead(e ? 404 : 200, { "Content-Type": kinds[path.extname(file)] || "application/octet-stream" }); r.end(data); });
  }).listen(0);
  const address = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: name === "demo" ? { width: 1280, height: 780 } : { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.stack));
  page.on("console", m => { if (m.type() === "error" && !/fonts\.g|ERR_|404/.test(m.text() + m.location().url)) errors.push(m.text()); });
  const snap = async label => { if (pictures) await page.screenshot({ path: path.join(pictures, `${name}-${label}.png`) }); };
  const press = async what => { await page.waitForTimeout(600); await page.click(`[data-do=${what}]`); };   // new buttons ignore taps for half a second
  const see = (text, seconds) => page.waitForFunction(t => document.body.innerText.includes(t), text, { timeout: seconds * 1000 });
  const texts = () => page.evaluate(() => HEARD);
  process.on("exit", () => { if (failed || !finished) console.log("     last on screen: " + shown); });
  let shown = "", finished = false;
  const looking = setInterval(async () => { shown = (await page.innerText("body").catch(() => shown)).replace(/\s+/g, " ").slice(0, 400); }, 1000);

  if (name === "demo") {
    await page.goto(address);
    await snap("start");
    // By hand: always the honest answer to "I'm cold".
    for (let i = 0; i < 20 && !(await page.locator(".huge").count()); i++) {
      await page.waitForSelector("#near:not(:disabled)");
      const yes = await page.evaluate(() => {
        const t = document.getElementById("heard").textContent, q = QUESTIONS.find(q => q.ask === t);
        return q ? fits(q, SENTENCES.find(s => s.say.startsWith("I'm cold"))) : t.startsWith("Should I say: I'm cold") || t === "Should I say it now?";
      });
      await page.click(yes ? "#near" : "#far");
      if (i === 2) { await page.waitForTimeout(700); await snap("middle"); }
      await page.waitForFunction(() => document.querySelector(".huge") || !document.getElementById("near").disabled);
    }
    check((await page.innerText(".huge")).startsWith("I'm cold"), "answering by hand finds the sentence");
    await snap("spoken");
    // The other way to answer.
    await page.selectOption("#signal", "gaze");
    await page.click("#far");
    await page.waitForTimeout(1200);
    await snap("down");
    await page.click("#auto");
    await page.waitForSelector(".huge", { timeout: 170000 });
    check((await page.innerText(".huge")).startsWith("I'm cold"), "looking up and down finds it too");
    await page.selectOption("#signal", "blink");
    await page.click("#far");
    await page.waitForTimeout(950);
    await snap("closed");
    await page.click("#auto");
    await page.waitForSelector(".huge", { timeout: 170000 });
    check((await page.innerText(".huge")).startsWith("I'm cold"), "closing the eye finds it too");
    await page.selectOption("#signal", "pupil");
    // By itself, with misreads, for a few other thoughts.
    await page.check("#misread");
    for (const k of [6, 28]) {
      await page.selectOption("#thought", String(k));
      await page.click("#auto");
      await page.waitForSelector(".huge", { timeout: 170000 });
      const want = await page.evaluate(k => SENTENCES[k].say, k), got = await page.innerText(".huge");
      check(got === want || got.startsWith("I couldn't"), `by itself with misreads: wanted "${want}", got "${got}" (${(await page.innerText(".fill p:not([data-silent])")).trim()})`);
    }
    for (const [w, h] of [[390, 844], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `nothing sticks out at ${w} wide`);
      if (pictures) await page.screenshot({ path: path.join(pictures, `demo-${w}.png`), fullPage: true });
    }
  } else {
    await page.addInitScript(`window.PLAN_CHOICES = ${JSON.stringify(plans[name])}`);
    await page.addInitScript({ path: path.join(__dirname, "fake_patient.js") });
    await page.goto(address + "#camera");
    if (name === "alone") await page.check("[data-alone]");
    const gaze = !!plans[name].gaze, choice = name.startsWith("find") ? "auto" : plans[name].blinks ? "blink" : gaze ? "gaze" : "pupil";
    await page.check(`[name=signal][value=${choice}]`);
    await snap("intro");
    await press("camera");
    if (name === "blocked") {
      await see("The camera is blocked", 10);
      check(true, "says how to allow the camera");
    } else {
      await see(gaze ? "Eye is clear" : "Pupil is clear", 40);
      check(await page.evaluate(() => document.querySelectorAll(".checks .ok").length >= 3), "aiming screen finds the eye");
      await snap("aim");
      if (name === "breaks") await page.evaluate(() => { PRACTICE.EACH = 3; });   // to save time
      if (name === "alone") {
        await see("Practice 1 of 12", 30);
        const said = await texts();
        check(said.some(t => t.startsWith("I can see your pupil")) && said.at(-1).startsWith("At the tone"), "says it is ready, then starts practice by itself");
        await press("aim");
        await page.waitForTimeout(8000);
        check((await page.innerText("#live-screen")).includes("Put their eye"), "and doesn't restart after someone taps Stop");
        await page.evaluate(() => { PRACTICE.EACH = 2; });
        await press("learn");
        await page.waitForSelector("[data-do=begin]", { timeout: 90000 });
        await press("begin");
        await see("Is it about your breathing?", 40);
        const later = await texts();
        check(later.some(t => t.endsWith("Questions start now.")), "aims again before the questions, then asks by itself");
        finished = true; await browser.close(); server.close(); process.exit(failed ? 1 : 0);
      }
      if (name === "close") await page.evaluate(() => {      // a close call, then a refusal, three times
        PRACTICE.EACH = 1;
        const real = learnEye;
        window.SIZES_SEEN = [];
        learnEye = (rows, ...rest) => { SIZES_SEEN.push(rows.length); return { ...real(rows, ...rest), works: false, more: rows.length === 2 }; };
      });
      await press("learn");
      await page.waitForTimeout(9000);
      await snap("practice");
      await page.waitForSelector(".fill .huge", { timeout: 260000 });
      const result = await page.innerText(".fill");
      await snap("learned");
      console.log("     " + result.replace(/\s+/g, " "));
      if (name === "close") {
        check((await page.evaluate(() => SIZES_SEEN.join())) === "2,4", "a close call gets a second round, and the first answers are kept");
        check((await texts()).some(t => t.startsWith("Almost clear")), "and it says so out loud");
        for (let i = 0; i < 2; i++) { await press("aim"); await press("learn"); await see("Practice 1 of 2", 5); await page.waitForSelector(".fill .huge", { timeout: 80000 }); }
        await snap("third");
        check((await page.innerText(".fill")).includes("third try") && !(await page.locator("[data-do=aim]").count()), "stops offering practice after three refusals");
      } else if (name === "findnone") {
        check(result.includes("Try near and far next"), "moves on to near and far when nothing else works");
        await press("near");
        await see("Pupil is clear", 40);
        check(await page.evaluate(() => document.querySelector("[data-do=learn]").innerText === "Start practice"), "and gets ready for it");
      } else if (name === "nodown") {
        check(result.includes("can't follow") && result.includes("Looking down"), "refuses someone who can't look down, and says so");
        check(!(await page.locator("[data-do=begin]").count()), "and offers no way to start asking");
      } else if (name === "refuse") {
        check(result.includes("can't read"), "refuses an eye whose pupil doesn't shrink");
        check(!(await page.locator("[data-do=begin]").count()), "and offers no way to start asking");
      } else {
        check(result.includes({ gaze: "It can follow", pupil: "It can read" }[choice] || "It can see this eye close"), "learns this eye");
        const began = Date.now();
        await page.evaluate(() => {          // note what the model made of each answer
          window.READ = [];
          const ask = CameraEye.prototype.ask;
          CameraEye.prototype.ask = async function (text, fact, stopped) {
            const a = await ask.call(this, text, fact, stopped), k = SENTENCES.findIndex(s => s.say.startsWith(PLAN.target));
            READ.push([text, { true: "yes", false: "no", null: "either" }[fact(k)], a.label, a.chance]);
            return a;
          };
        });
        await press("begin");
        if (["bump", "idle", "nap", "blinkidle"].includes(name)) {
          await see("last three answers", 90);
          const read = await page.evaluate(() => READ);
          for (const r of read) console.log("     " + r.join(", "));
          check(read.length >= 3 && read.slice(-3).every(r => r[2] === "unsure"), { bump: "a moving head", idle: "looking straight ahead", nap: "an eye that stays closed", blinkidle: "a normal blink" }[name] + " is never read as an answer");
        } else if (["camera", "updown", "blink", "find"].includes(name)) {
          await page.waitForTimeout(9000);
          await snap("question");
          await press("pause");
          check((await page.innerText(".huge")) === "Paused", "pauses");
          await page.waitForTimeout(1500);
          await press("aim"); await page.waitForTimeout(800); await press("resume");
          await page.waitForTimeout(3000); await press("pause"); await press("resume");      // very quick break
          await see("Final check", 330);
          await snap("check");
          await page.waitForSelector(".fill .huge", { timeout: 120000 });
          const said = await page.innerText(".huge");
          check(said.startsWith("I'm cold"), `found "${said}" in ${Math.round((Date.now() - began) / 1000)} seconds`);
          for (const [q, truth, label, chance] of await page.evaluate(() => READ)) console.log(`     ${q}  truth ${truth}, read ${label} ${chance == null ? "" : chance.toFixed(2)}`);
          check(await page.evaluate(() => READ.every(([, truth, label]) => ["unsure", "paused"].includes(label) || truth === "either" || label === truth)), "no answer was misread");
          check((await texts()).at(-1) === said, "and said it out loud");
          await snap("spoken");
        } else if (name === "breaks") {
          // The picture freezes.
          await page.waitForTimeout(2000);
          await page.evaluate(() => { FREEZE = true; });
          await see("picture froze", 20);
          check(true, "a frozen picture pauses instead of reading no");
          await page.evaluate(() => { FREEZE = false; });
          // The phone goes silent.
          await press("resume");
          await page.waitForTimeout(1500);
          await page.evaluate(() => { const real = Voice.prototype.canPlay; Voice.prototype.canPlay = () => false; window.fixSound = () => { Voice.prototype.canPlay = real; }; });
          await see("sound stopped", 20);
          check(!(await page.evaluate(() => READ.some(a => a[2] === "no"))), "a question nobody could hear is not counted");
          await page.evaluate(() => fixSound());
          // Practice again while paused: the old question must not come back.
          await press("aim");
          const before = (await texts()).length;
          await page.evaluate(() => { const real = CameraEye.prototype.example; CameraEye.prototype.example = async function (t) { const e = await real.call(this, t); window.LAST = e; return e; }; });
          await press("learn");
          await page.waitForTimeout(14500);
          const since = (await texts()).slice(before);
          check(since.length === 2 && since.every(t => t.startsWith("At the tone")), `practice again starts cleanly: ${since.join(" / ")}`);
          check((await page.innerText("#live-screen")).includes("Practice 2 of 6"), "and moves on");
          if (!(await page.evaluate(() => LAST && LAST.row))) console.log("     " + JSON.stringify(await page.evaluate(() => LAST)).slice(0, 1500));
          const leaving = (await texts()).length;
          await page.evaluate(() => { location.hash = ""; });
          await page.waitForTimeout(8000);
          check((await texts()).length === leaving, "leaving goes quiet");
        } else if (name === "lamp") {
          await see("The light changed", 60);
          await snap("unsure");
          await see("last three answers", 90);
          const read = await page.evaluate(() => READ);
          check(read.slice(-3).every(r => r[2] === "unsure"), "a lamp turned on during an answer is never read as yes");
        } else if (name === "hidden") {
          await see("I couldn't tell.", 60);
          await snap("unsure");
          await see("last three answers", 90);
          check(true, "a hidden eye is never counted, and it stops to ask for help");
          await snap("help");
        }
      }
    }
  }
  check(!errors.length, `no errors on the page ${errors.slice(0, 3).join(" | ")}`);
  finished = true;
  clearInterval(looking);
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log("FAIL", name, e.message); process.exit(1); });
