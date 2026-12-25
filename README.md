# Look Out Loud

**It reads the size of the pupil, not where you look.**

For people who are awake but can't speak, and can't hold their eyes steady enough for an eye tracker, but can still see and change focus. Anyone who can blink or look up and down on purpose should use that first. A phone asks yes or no questions out loud, reads each answer from the size of one pupil, and narrows 34 sentences down to the one they mean. It speaks that sentence only after three checks.

- **Yes:** look at a dot 15 cm away. The pupil shrinks.
- **No:** keep looking at the far wall. The pupil stays wide.

**Status, Dec 23, 2026:** the whole app works in a desktop browser with a fake camera. A first try on an iPhone found the pupil but was too slow to finish setup. No real person has answered a question with it. This is a student prototype, not a medical device.

Claude (AI) wrote the first version of all the code. `AI_LOG.md` lists everything we didn't write ourselves.

## Try it

**https://will12liu.github.io/look-out-loud/** opens the demo. To run it on your own computer:

```
python3 -m http.server
```

Run that in this folder, then open http://localhost:8000 .

- **The first page is the demo.** You control a drawn eye. It needs no camera.
- **"Camera prototype"** (or `#camera` at the end of the address) is the real app. On a phone it needs an https address, because browsers block the camera anywhere else.

## Use it with only a Mac's screen and an iPhone

This is what `#camera` opens on a computer. There is no pen, no far wall and no sound to set up.

1. Lock the iPhone and lean it on its side against the bottom of the Mac's screen, back camera facing you. It becomes the Mac's camera (Apple calls this Continuity Camera).
2. Sit with your face about 30 cm from it, indoors, away from windows.
3. Two circles, YES and NO, slowly take turns being bright. Look at your answer. The pupil shrinks when that circle gets bright and opens when it gets dark, and the app sees which circle it follows. One answer takes about 15 seconds.
4. A short lesson shows this and lets you try a yes and a no. Then 6 practice answers decide if it can read this eye, or 12 if it's a close call.

`circles.js` holds the method. Both circles together always give the same light. It still reads the size of the pupil, not where you look: the direction of the eye is never used. Looking at neither circle usually gives no answer, while with near and far looks it counts as no.

**What is shown, and what isn't.** The idea comes from Mathôt et al. (2016), where 10 people picked one of two options correctly 89% of the time, in about 15 seconds. They used a lab eye tracker, faster changes, and kept their eyes on the middle. We changed all three, so their score isn't ours. We checked the method on 132 people's recorded resting pupils: with no reaction to the circles, 0.6% of 3,000 simulated practices passed. With a simulated 10% reaction 64% passed, and with 20%, 89%. The reactions were made up by us. **It has not been tested on a real eye yet.**

## Use it with near and far looks, on a Mac

Press "Use a pen instead" on the setup page.


This is the easier way, because the person can see the questions. The iPhone is the Mac's camera (Apple calls this Continuity Camera), and the Mac's screen is also the far thing to look at.

1. Open `#camera` in Chrome on the Mac. Put the Mac 2 m away, straight ahead.
2. Lock the iPhone and put it on a stand 25 cm from the face, just below the view of the screen, back camera facing them. Both eyes must be in the picture. If the Mac doesn't see the iPhone, plug it in.
3. Fix a pen so its tip is 15 cm from the eyes. The pen tip does the job of the dot: looking at something near makes the pupil shrink.
4. Start the camera. The app picks the iPhone, or switches to it when it connects, and says which camera it is using. A Mac's own camera usually can't see a dark pupil. Practice starts by itself once it sees the pupil.

**It works without sound.** A hot air balloon on the screen shows when to answer. While it is on the ground, look at it. When it takes off, look at the pen tip for yes, or keep looking at the balloon for no. It floats up for the 5 seconds of the answer, then lands. The balloon and the background never change size or color, because a brighter screen would shrink the pupil too. The balloon can't make the eye focus nearer or farther. Only the pen tip does that. If an answer can't be read, the screen says why and asks again, and it stops after 3.

**A face comes first.** `face.js` finds the face with Google's MediaPipe, and only one of its two eyes can be followed. Before this, the app once took a black and white shirt for an eye. On a phone, close to one eye, there is no whole face to find, so this check is only on computers.

## Use it with only an iPhone

1. Put the iPhone on a stand, back camera facing one eye, 35 cm away. The caregiver sees the screen.
2. Fix a dot 15 cm from the eye, out of the camera's way. Put one lamp to the side.
3. Aim until all three checks pass. Testing alone? Tick "I'm alone" before starting. The phone then says out loud how to aim, and starts practice by itself. Three beeps mean: look at the screen.
4. Practice for about 2 and a half minutes: 6 near looks and 6 far looks, in random order. If it's a close call, it asks for 12 more. The app starts from a shared starter model and adjusts it to this eye. If it can't tell near from far, it says so and won't ask questions, and it stops offering after three tries.
5. Ask. Each question takes about 11 to 13 seconds.

"Save numbers" after practice downloads the pupil sizes and labels, with no pictures. They could be used to improve the shared model later.

## How it works

| File | What it does |
|---|---|
| `sentences.js` | Every sentence and question. **Edit this one to change what it can say** |
| `guesser.js` | Picks the next question and updates each sentence's chance (Bayes' rule) |
| `learn.js` | Learns yes and no from the practice answers (logistic regression), starting from a shared model |
| `conversation.js` | The order of things: ask, narrow down, check three times, speak |
| `camera.js` | The real eye: camera, timing and setup |
| `demo.js`, `eye.js` | The drawn eye: how it answers, and its iris fibers and lashes |
| `narrowing.js` | Draws all 34 sentences on the demo page, squeezed as they become unlikely |
| `screens.js`, `style.css` | How everything looks. The six colors are at the top of `style.css` |
| `voice.js` | Speech and tones |
| `engine/` | The pupil tracker, the eye model we trained, and ONNX Runtime |
| `training/` | The code that trained both models, and how to run it. The app doesn't use this folder |

The demo and the real eye run the same `conversation.js`, `guesser.js` and yes/no code. In the demo, both the pupil and the practice answers are made up, so it shows the conversation, not that the camera works.

**Wrong answers.** A "no" makes a sentence less likely but never impossible, so later answers can undo a mistake. An answer never counts for more than 9 to 1.

**Urgent needs first.** The first question is always about breathing. A yes to breathing, chest pain or throwing up shows the caregiver "Check them now" straight away. Breathing, suction, pain, chest pain and throwing up are offered for checking sooner than the rest.

**A way out.** After every 10 answers it asks "Should I stop, so someone can ask you another way?", for someone who is tired or whose need isn't in the list.

**Answers that don't agree.** Someone confused or half asleep can give yes and no at random. It offers a sentence only if the answers fit it at least 4 times better than coin flips would.

**The final checks.** Before speaking, it asks "Should I say: ...?" and needs a yes, then "Did I get it wrong?" and needs a no, then "Should I say it now?" and needs another yes. Doing nothing looks like a no, so the last check has to be a yes. If the caregiver pauses in the middle, the checks start over.

**Light.** Light shrinks the pupil too, and that looks the same as a yes. If the whole picture gets more than 12% brighter or darker during an answer, the app throws the answer away and asks again. The phone's automatic exposure can hide part of a change, so the room light should still stay steady.

**When it stops by itself.** It pauses instead of guessing if the picture freezes, if the phone's sound stops, if a question couldn't be spoken, or after 3 unreadable answers in a row.

**The eye model.** We trained `engine/eye_model.onnx` on drawn eyes, real eye photos and everyday photos without a close-up eye (credits below). On photos of 15 people it had never seen, it was off by 0.015 of the iris size on average. An earlier version was off by 0.013, but it took something else for an eye in 30% of 544 everyday photos, on the first guess. This one does that in 0.4%. It also loses the pupil less often in dark or blurry pictures. Its weak spots are pupils hidden by glare, which it sometimes reads anyway, and eyes seen from the side. The first version, trained only on drawn eyes, was off by 0.042. AI marked the outlines we measured against, and no person has checked them. It also says how much it doubts each reading, and `engine/pupil.js` skips the doubtful ones, so always replace those two files together.

## What was tested

| Test | Result |
|---|---|
| 3,200 made-up conversations, no misreads | Always found the sentence, usually in 12 answers |
| Same, 10% of answers misread | Usually 20 answers. No wrong sentence was spoken, gave up 7% |
| Same, 20% misread | Usually 25 answers. Wrong sentence 0.7%, gave up 51% |
| "It's hard to breathe", no misreads | 8 answers |
| Nobody answering, but 10% of readings are a false yes | Something was spoken 0.6% of the time |
| Nobody answering, 20% false yes | Something was spoken 3.3% of the time |
| Random yes and no | Something was spoken 20% of the time, mostly "Please stop the questions". Another sentence in about 3% (separate simulation) |
| Questions with a cartoon eye that shrinks 20%, after practice | Right sentence in about 3 minutes, including two pauses |
| Cartoon eye that never shrinks | Refused after practice, as it should |
| Practice replayed on 72 people's recorded resting pupils, with simulated near looks | At a 15% shrink, 85% pass practice and 56% of everyone ends with the right sentence. At 20%, 97% and 85%. With no shrink, 0.4% pass. None of these people were used to train the starter model |
| Eye hidden halfway | Counted nothing, asked again, then stopped for help |
| Lamp turned on during each answer | Threw out every answer, then stopped for help. With the check off, it read two "no" answers as "yes" |
| Picture freezes, sound stops, pausing, leaving | Paused or stopped cleanly, and counted nothing |
| Two real clips of a dark brown eye as the camera (not in this repo) | Found the eye and circled the pupil, with all three setup checks passing. Yes/no was not tested |
| The same two clips shrunk until the iris was 48 pixels wide, with noise added | Pupil sizes followed the full-size ones (correlation 0.93 or better, off by 0.004 on average). The app asks for 50 pixels. Blur or video compression could make a real small eye harder to read than these |

Run `npm install`, then `npx playwright install chromium`. `npm test` checks the logic, `node tests/needs.js` shows each sentence and needs that aren't in the list, and `npm run test:camera` plays a full fake-camera session (about 6 minutes). `node tests/iphone.js` copies ways iPhone Safari might misbehave and prints what someone alone would hear. `node tests/browser.js` with `computer`, `alone`, `breaks`, `refuse`, `close`, `hidden`, `lamp`, `blocked` or `demo` tests the other cases. The 72-person replay came from a separate test that isn't in this folder.

## Settings you can change

| Choice | Where |
|---|---|
| The name "Look Out Loud" | `index.html` |
| The 34 sentences and 43 questions | `sentences.js` |
| Practice before every session, 12 answers or 24 if it's close, and how clearly near and far must differ | top of `learn.js` |
| 90% sure before offering a sentence | top of `guesser.js` |
| Stops for help after 3 unreadable answers in a row | top of `conversation.js` |
| An answer is thrown out if the light changes by 12% | top of `camera.js` |
| Demo questions start silent. The final sentence is always spoken | the `sound` checkbox in `index.html` |

## Not known yet

- Whether a person can shrink their pupil on purpose well enough. The practice step is the first real test of that.
- Whether it works from start to end on an iPhone. In a first short try on Dec 23 it found the pupil, but ran slowly and didn't get through setup. Not known: camera, sound, speed, and whether the phone gets hot. The setup screen shows the picture size, zoom and speed in small text. If it says "no camera zoom", and the picture is smaller than 4K, the phone has to be closer than 35 cm.
- Whether it works for anyone who is paralyzed. Some people can't change focus, and then this method won't work for them. Focusing up close also gets harder with age, and many people over about 45 can't focus at 15 cm. We haven't tested whether their pupil still shrinks enough.

It is too slow for emergencies and does not replace a call button.

## Credits and earlier work

Answering through the pupil is not our idea. What we are trying is an ordinary phone camera, dark eyes, and questions that narrow down to a whole sentence. In 2021, one stroke patient answered 8 of 10 questions correctly with this same near look. Earlier work:

- Lorenzo Villalobos et al. (2021). When assistive eye tracking fails: Communicating with a brainstem-stroke patient through the pupillary accommodative response. https://doi.org/10.1016/j.bspc.2021.102515
- Stoll et al. (2013). Pupil responses allow communication in locked-in syndrome patients. Current Biology 23(15), R647-R648. https://doi.org/10.1016/j.cub.2013.06.011
- A 2022 study used the near look to play a game, with an infrared camera on glasses. https://www.mdpi.com/2079-9292/11/22/3713
- Mathôt et al. (2016). The Mind-Writing Pupil. PLOS ONE 11(2), e0148805. https://doi.org/10.1371/journal.pone.0148805

The eye model also learned from real photos. These three sets of eyes are CC BY 4.0:

- Kwang-Keun Oh, clinic photos of irises. They came without pupil outlines. A program Claude wrote fitted them, and no person has checked them. https://doi.org/10.5281/zenodo.4381080
- MyaMashudi, MIREIS. https://doi.org/10.5281/zenodo.15735333
- Akturk, Aydemir and Hama Rashid, Classification of Eye Images by Personal Details. We used adults only. Claude agents marked them, and no person has checked the marks. https://zenodo.org/records/6979284

It learned what is not an eye from everyday photos in [COCO 2017](https://cocodataset.org), by many Flickr photographers. [This list](training/pupil_finder/not-an-eye-photo-credits.csv) has each photo's link and license (CC BY 2.0, CC BY-SA 2.0 or no known copyright restrictions). The photos are not in this repo.

The face finder is MediaPipe Face Landmarker by Google (Apache 2.0, see `engine/LICENSE-mediapipe.txt`). ONNX Runtime Web 1.31.1 is by Microsoft (MIT, see `engine/LICENSE-onnxruntime.txt`). The font is Figtree (SIL Open Font License). `AI_LOG.md` lists everything we did not write ourselves.
