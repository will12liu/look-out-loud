// node tests/iphone.js [scenario ...]   Plays iPhone troubles in desktop Chromium
// (see fake_iphone.js) and prints what someone who can't see the screen hears.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const kinds = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
// at: [seconds after the first practice prompt or question, code to run]. ask: skip practice, test the questions.
const ignore = "s => window.IN_TAP ? 'ok' : 'ignored'";
const S = {
  plain: {}, noend: { T: { speech: "noend" } }, late: { T: { speech: "late" } }, nostart: { T: { speech: "nostart" } },
  error: { T: { speech: "error" } }, ignored: { fn: ignore },
  "error-once": { at: [[9, "TROUBLE.speech = () => { TROUBLE.speech = 'ok'; return 'error'; }"]] },
  interrupted: { at: [[8, "SOUND = 'interrupted'"]] }, "interrupted-back": { at: [[8, "SOUND = 'interrupted'"], [20, "SOUND = 'ok'"]] },
  "ask-interrupted": { ask: 1, at: [[8, "SOUND = 'interrupted'"]] },
  "sound-silent": { at: [[8, "SOUND = 'silent'"]] }, "ask-sound-silent": { ask: 1, at: [[8, "SOUND = 'silent'"]] },
  hide: { at: [[8, "hide(true); SOUND = 'silent'"], [12, "hide(false)"]] },
  "video-pause": { at: [[8, "$('video').pause()"], [22, "$('video').pause()"]] }, "ask-video-pause": { ask: 1, at: [[8, "$('video').pause()"], [22, "$('video').pause()"]] },
  "no-rvfc": { T: { noFrameCallback: true } }, "ask-no-rvfc-freeze": { ask: 1, T: { noFrameCallback: true }, at: [[3, "FREEZE = true"]] },
  "rvfc-lost": { at: [[8, "LOSE = true"]] }, "rvfc-dead": { at: [[8, "LOSE = 'always'"]] },
  "freeze-3s": { at: [[8, "FREEZE = true"], [11, "FREEZE = false"]] },
  "mute-unmute": { at: [[8, "TRACK.dispatchEvent(new Event('mute')); FREEZE = true"], [18, "TRACK.dispatchEvent(new Event('unmute')); FREEZE = false"]] },
  "freeze-aim": { early: [[4, "FREEZE = true"]] }, ended: { at: [[8, "TRACK.dispatchEvent(new Event('ended'))"]] },
  no4k: { T: { no4K: true } }, busy: { T: { cameraBusy: true } },
  "1080-land": { T: { w: 1920, h: 1080 } }, "720-land": { T: { w: 1280, h: 720 } }, "720-port": { T: { w: 720, h: 1280, eye: { scale: 0.9 } } }, "4k-land": { T: { w: 3840, h: 2160, eye: { scale: 1.2 } } },
  "1080-35cm": { T: { w: 1920, h: 1080, eye: { scale: 0.29 } } }, "4k-35cm": { T: { w: 3840, h: 2160, eye: { scale: 0.58 } } },
  rotate: { at: [[8, "OUT.width = 1920; OUT.height = 1080"]] }, "ask-rotate": { ask: 1, at: [[8, "OUT.width = 1920; OUT.height = 1080"], [20, "OUT.width = 1080; OUT.height = 1920"], [32, "OUT.width = 1920; OUT.height = 1080"]] },
  "zoom-2": { T: { zoom: 2 } }, "zoom-1": { T: { zoom: 1 } }, "zoom-none": { T: { zoom: "none" } }, "zoom-hangs": { T: { zoom: 1, zoomHangs: true } },
  drift: { at: [[8, "APPROX.x = 900"], [50, "APPROX.x = 0"]] }, "ask-drift": { ask: 1, at: [[8, "APPROX.x = 900"]] }, "away": { T: { eye: { x: 900 } } },
  flicker: { early: [[0, "setInterval(() => { APPROX.x = APPROX.x ? 0 : 900; }, 1700)"]] },
  "lost-in-countdown": { early: [[7, "APPROX.x = 900"], [22, "APPROX.x = 0"]] }, "lost-cancel-ends": { T: { cancelEnds: true }, early: [[7, "APPROX.x = 900"]] },
  blurred: { T: { eye: { scale: 2.6, blur: 30 } } }, two: { T: { w: 1920, h: 1080, eye: { two: true } } }, "ask-two": { ask: 1, T: { w: 1920, h: 1080, eye: { two: true, x: 40 } } },
  slow: { T: { slow: 0.13 } }, "ask-slow": { ask: 1, T: { slow: 0.13 } }, nowake: { T: { noWakeLock: true } },
  "model-slow": { model: 20 }, "model-fails": { model: -1 }, "model-hangs": { model: 1000 },
};
const wanted = process.argv.slice(2), seconds = +(process.env.SECONDS_EACH || 75);
(async () => {
  const server = http.createServer((q, r) => {
    const file = path.join(root, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html"));
    fs.readFile(file, (e, data) => { r.writeHead(e ? 404 : 200, { "Content-Type": kinds[path.extname(file)] || "application/octet-stream" }); r.end(data); });
  }).listen(0);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
  const play = async name => {
    const s = S[name], page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(), errors = [];
    page.on("pageerror", e => errors.push(e.stack));
    if (s.model) await page.route("**/eye_model.onnx", async route => { if (s.model < 0) return route.abort(); await new Promise(d => setTimeout(d, s.model * 1000)); await route.continue().catch(() => {}); });
    await page.addInitScript(`window.TROUBLE_CHOICES = ${JSON.stringify(s.T || {})}; ${s.fn ? `TROUBLE_CHOICES.speech = ${s.fn};` : ""} window.PLAN_CHOICES = {};`);
    await page.addInitScript({ path: path.join(__dirname, "fake_patient.js") });
    await page.addInitScript({ path: path.join(__dirname, "fake_iphone.js") });
    await page.goto(`http://localhost:${server.address().port}/#camera`);
    if (!s.ask) await page.check("[data-alone]");
    await page.waitForTimeout(600);
    await page.click("[data-do=camera]");
    const began = await page.evaluate(() => { note("tap", "start"); return performance.now(); });
    const events = list => page.evaluate(list => { for (const [at, code] of list || []) setTimeout(() => { note("EVENT", code); (0, eval)(code); }, at * 1000); }, list);
    if (s.early) { await page.waitForFunction(() => LOG.some(l => l[2] === "aim"), null, { timeout: 60000 }).catch(() => {}); await events(s.early); }
    if (s.ask) { await page.waitForFunction(() => document.querySelectorAll(".checks .ok").length >= 3, null, { timeout: 60000 }); await page.evaluate(() => { LIVE.eye.model = STARTER; LIVE.begin(); }); await events(s.at); }
    else if (s.at) { await page.waitForFunction(() => LOG.some(l => l[2] === "practice"), null, { timeout: 60000 }).then(() => events(s.at), () => {}); }
    const left = seconds * 1000 - await page.evaluate(b => performance.now() - b, began);
    await page.waitForTimeout(Math.max(0, left));
    const log = await page.evaluate(() => { note("end", document.querySelector("#live-screen").innerText.replace(/\s+/g, " ").slice(0, 160)); return LOG; });
    // The longest time with nothing to hear, up to a finished practice.
    const from = log.find(l => l[1] === "tap")[0], heard = [from, ...log.filter(l => /^(says|said|tone)$/.test(l[1]) && l[0] >= from).map(l => l[0]), log.at(-1)[0]];
    let quiet = 0, when = 0; heard.forEach((t, i) => { if (i && t - heard[i - 1] > quiet) { quiet = t - heard[i - 1]; when = heard[i - 1]; } });
    const count = k => log.filter(l => l[1] === k).length;
    const out = [`== ${name}: quiet ${quiet.toFixed(0)}s from ${when}, false answers ${count("FALSE ANSWER")}, cut off ${count("cut off")}, tone over speech ${count("TONE OVER SPEECH")}, errors ${errors.length} ${errors[0] || ""}`];
    if (!process.env.SHORT) for (const l of log) if (l[1] !== "said") out.push(`   ${l[0]} ${l[1]}: ${l[2]}`);
    console.log(out.join("\n"));
    await page.context().close();
  };
  const list = wanted.length ? wanted : Object.keys(S), workers = +(process.env.PAGES || 3);
  await Promise.all(Array.from({ length: workers }, async () => { while (list.length) { const n = list.shift(); await play(n).catch(e => console.log("== ", n, "FAIL", e.message)); } }));
  await browser.close(); server.close();
})();
