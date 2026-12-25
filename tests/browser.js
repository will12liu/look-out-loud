// node tests/browser.js camera|circles|flat|computer|named|confused|shirt|missed|breaks|refuse|close|alone|hidden|lamp|blocked|demo [picture folder]
// Needs Playwright. Plays whole sessions in desktop Chromium with a fake
// camera, so it says nothing about real eyes or iPhones.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const [name = "demo", pictures] = process.argv.slice(2);
const root = path.join(__dirname, "..");
const kinds = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const plans = {
  camera: {}, circles: { computer: true }, flat: { computer: true, shrink: 0 }, computer: { computer: true, pen: true }, confused: { computer: true, pen: true, shrink: 0 }, named: { computer: true, phone: "//", late: 9000 }, shirt: { computer: true, noFace: true }, missed: { computer: true }, refuse: { shrink: 0 }, close: {}, alone: {}, hidden: { hideAfter: 14 }, lamp: { lampAfter: 13 }, blocked: { noCamera: true }, breaks: {}, demo: {},
};
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${text}`); if (!ok) failed++; };

(async () => {
  const server = http.createServer((q, r) => {
    const file = path.join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    fs.readFile(file, (e, data) => { r.writeHead(e ? 404 : 200, { "Content-Type": kinds[path.extname(file)] || "application/octet-stream" }); r.end(data); });
  }).listen(0);
  const address = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: ["demo", "circles", "flat", "computer", "confused", "named", "shirt", "missed"].includes(name) ? { width: 1280, height: 780 } : { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.stack));
  page.on("console", m => { if (m.type() === "error" && !/fonts\.g|ERR_|404/.test(m.text() + m.location().url)) errors.push(m.text()); });
  const snap = async label => { if (pictures) await page.screenshot({ path: path.join(pictures, `${name}-${label}.png`) }); };
  const press = async what => { await page.waitForTimeout(600); await page.click(`[data-do=${what}]`); };   // new buttons ignore taps for half a second
  const see = (text, seconds) => page.waitForFunction(t => document.body.innerText.includes(t), text, { timeout: seconds * 1000 });
  const texts = () => page.evaluate(() => HEARD);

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
      await page.click(yes ? "#near" : "#far", { position: { x: 60, y: 50 } });      // the eye covers the middle of the wall
      if (i === 2) { await page.waitForTimeout(700); await snap("middle"); }
      await page.waitForFunction(() => document.querySelector(".huge") || !document.getElementById("near").disabled);
    }
    check((await page.innerText(".huge")).startsWith("I'm cold"), "answering by hand finds the sentence");
    await snap("spoken");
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
    await snap("intro");
    await press("camera");
    if (name === "shirt") {                       // something that looks like an eye, but there is no face
      await see("I can't see a face", 40);
      await page.waitForTimeout(8000);
      check(!(await page.locator(".checks .ok").count()), "nothing counts as an eye without a face");
      check((await page.innerText(".cameras")).includes("Using My iPhone Camera"), "says which camera is in use");
    } else if (name === "named") {                // the iPhone links late, and its name doesn't say iPhone
      await see("this computer's own camera", 20);
      const box = await page.locator("[data-no-iphone]").boundingBox();
      check(box.width > 400 && box.height < 200, "the note about the iPhone isn't squeezed");
      await snap("before");
      await see("Using // Camera", 30);
      check(await page.inputValue("#cameras") === "// Camera", "switches to it by itself");
      check(await page.locator("[data-no-iphone]").isHidden(), "and stops asking for an iPhone");
      await snap("after");
    } else if (name === "blocked") {
      await see("The camera is blocked", 10);
      check(true, "says how to allow the camera");
    } else {
      await see("Pupil is clear", 40);
      check(await page.evaluate(() => document.querySelectorAll(".checks .ok").length >= 3), "aiming screen finds the eye");
      await snap("aim");
      if (name === "circles") {                   // only the screen: YES and NO take turns being bright
        await see("Look at your answer", 40);
        await snap("lesson");
        await see("Try", 25); await see("Look at YES", 5);
        await page.waitForTimeout(6000);
        await snap("tryout");
        await see("I read YES", 30);
        await snap("yes");
        await see("I read NO", 60);
        check(true, "the lesson reads a yes and a no that don't count");
        await see("Practice 1 of 6", 30);
        await page.waitForTimeout(5000);
        await snap("practice");
        const sums = await page.evaluate(async () => {      // the two circles together must always give the same light
          const light = n => (+document.querySelector(`[data-circle=${n}]`).style.background.match(/\d+/)[0] / 255) ** 2.2, all = [];
          for (let i = 0; i < 60; i++) { all.push(light("yes") + light("no")); await wait(0.05); }
          return [Math.min(...all), Math.max(...all)];
        });
        check(sums[1] - sums[0] < 0.03, `both circles always add up to the same light (${sums.map(s => s.toFixed(3)).join(" to ")})`);
        await page.waitForSelector("[data-do=begin]", { timeout: 200000 });
        console.log("     " + (await page.innerText(".fill")).replace(/\s+/g, " "));
        await snap("learned");
        await press("begin");
        await see("Is it about your breathing?", 40);
        await page.waitForTimeout(5000);
        await snap("question");
        await page.waitForSelector(".three", { timeout: 400000 });
        await page.waitForTimeout(6000);
        await snap("check");
        await page.waitForSelector("[data-do=again]", { timeout: 150000 });
        check((await page.innerText(".huge")).startsWith("I'm cold"), "finds the sentence");
        check(errors.length === 0, `no errors on the page ${errors[0] || ""}`);
        await browser.close(); server.close(); process.exit(failed ? 1 : 0);
      }
      if (name === "flat") {                      // the pupil doesn't follow the circles
        await see("Look at your answer", 40);
        await press("skip");
        await see("Yes and no looked the same", 300);
        await snap("result");
        check(!(await page.locator("[data-do=begin]").count()), "refuses an eye that doesn't follow the circles");
        check((await page.innerText(".fixes")).includes("look only at that one"), "and says what to change");
        await browser.close(); server.close(); process.exit(failed ? 1 : 0);
      }
      if (name === "computer") {
        check(await page.inputValue("#cameras") === "My iPhone Camera", "picks the iPhone by itself");
        await page.evaluate(() => { PRACTICE.EACH = 3; });
        await see("You answer with your pupil", 40);
        await snap("lesson1");
        await see("Wait for the balloon", 25);
        await snap("lesson2");
        await see("Try a yes", 25);
        await page.waitForTimeout(7500);
        await snap("tryout");
        await see("That's a yes", 25);
        await snap("yes");
        await see("That's a no", 40);
        await snap("no");
        check(true, "the lesson lets them try a yes and a no first");
        await see("Practice 1 of 6", 40);
        check(true, "starts practice by itself");
        await page.waitForTimeout(8000);
        await snap("practice");
        await page.waitForSelector("[data-do=begin]", { timeout: 120000 });
        await press("begin");
        await see("Is it about your breathing?", 40);
        await snap("question");
        const colors = new Set();                       // the screen must not get brighter: light shrinks the pupil too
        for (let i = 0; i < 1000 && !(await page.locator("[data-do=again]").count()); i++) {
          colors.add(await page.evaluate(() => getComputedStyle(document.querySelector("#live .screen")).backgroundColor));
          if (await page.locator(".three").count() && !colors.has("seen")) { colors.add("seen"); await snap("check"); }
          await page.waitForTimeout(250);
        }
        colors.delete("seen");
        check((await page.innerText(".huge")).startsWith("I'm cold"), "finds the sentence");
        check(colors.size === 1, "the screen keeps one background the whole time");
        check(errors.length === 0, `no errors on the page ${errors[0] || ""}`);
        await browser.close(); server.close(); process.exit(failed ? 1 : 0);
      }
      if (name === "confused") {                  // the pupil never shrinks: the lesson and the result must say what to change
        await page.evaluate(() => { PRACTICE.EACH = 2; });
        await see("You answer with your pupil", 40);
        await press("next"); await press("next");
        await see("Not quite", 40);
        await snap("notquite");
        await page.waitForSelector("[data-do=skip]:text('Practice anyway')", { timeout: 90000 });
        check(true, "after three tries the lesson waits for a choice");
        await press("skip");
        await see("Yes and no looked the same", 120);
        await snap("result");
        check((await page.innerText(".fixes")).includes("until you see it sharply"), "the result says what to change");
        await press("how");
        await see("You answer with your pupil", 40);
        check(true, "and the lesson can be seen again");
        await browser.close(); server.close(); process.exit(failed ? 1 : 0);
      }
      if (name === "missed") {                    // the eye can't be seen during practice: it must say so on the screen, and not go on forever
        await see("Look at your answer", 40);
        await press("skip");
        await see("Practice 1 of 6", 60);
        await page.evaluate(() => { PLAN.hideAfter = 0; });
        await see("I couldn't read that one", 60);
        await snap("missed");
        check((await page.innerText("#live-screen")).includes("I could only see your pupil"), "says on the screen why an answer wasn't counted");
        await see("because I missed 3 answers", 90);
        await snap("stopped");
        check(true, "stops after three and says why");
        await press("learn");
        await see("Practice can't start yet", 5);
        check(true, "won't start practice while it can't see the pupil");
        await browser.close(); server.close(); process.exit(failed ? 1 : 0);
      }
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
        await browser.close(); server.close(); process.exit(failed ? 1 : 0);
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
      } else if (name === "refuse") {
        check(result.includes("can't read"), "refuses an eye whose pupil doesn't shrink");
        check(!(await page.locator("[data-do=begin]").count()), "and offers no way to start asking");
      } else {
        check(result.includes("It can read"), "learns this eye");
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
        if (name === "camera") {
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
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log("FAIL", name, e.message); process.exit(1); });
