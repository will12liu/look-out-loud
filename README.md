# Look Out Loud

**Two ways to answer: with the size of the pupil, or by looking up and down.**

For people who are awake but can't move or speak. A phone asks yes or no questions out loud, reads each answer from one eye, and narrows 34 sentences down to the one they mean. It speaks that sentence only after three checks.

| | Look up or down | Look near or far |
|---|---|---|
| For | someone who can still look up and down. In locked-in syndrome that is [often the movement that is left](https://pmc.ncbi.nlm.nih.gov/articles/PMC549115) | someone who can't move their eyes but can change focus |
| Yes | look up | look at a dot 15 cm away. The pupil shrinks |
| No | look down | keep looking at the far wall. The pupil stays wide |
| Doing nothing | counts as no answer | looks like a no |
| Practice | 8 answers, about 1 minute | 12 answers, about 2 and a half minutes |
| Each question | about 9 seconds | about 12 seconds |

**Status, Dec 23, 2026:** the whole app works in a desktop browser with a fake camera. It has not run on an iPhone, and no real person has answered a question with it. This is a student prototype, not a medical device.

## Try it

```
python3 -m http.server
```

Run that in this folder, then open http://localhost:8000 .

- **The first page is the demo.** You control a drawn eye. It needs no camera.
- **"Camera prototype"** (or `#camera` at the end of the address) is the real app. On a phone it needs an https address, because browsers block the camera anywhere else.

## Use it with a real eye

Choose how they will answer on the first screen. For up and down, skip the dot in step 2, and tell them to look straight ahead until the high tone, then up or down until the low tone. Keep the phone level with their face. The steps below are for near and far.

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
| `gaze.js` | Follows the eye as it looks up and down, and reads yes and no from it |
| `signals.js` | The words and timing that differ between the two ways to answer |
| `learn.js` | Learns yes and no from the practice answers (logistic regression), starting from a shared model |
| `conversation.js` | The order of things: ask, narrow down, check three times, speak |
| `camera.js` | The real eye: camera, timing and setup |
| `demo.js` | The drawn eye |
| `screens.js`, `style.css` | How everything looks. The six colors are at the top of `style.css` |
| `voice.js` | Speech and tones |
| `engine/` | The pupil tracker, the eye model we trained, and ONNX Runtime |
| `training/` | The code that trained both models, and how to run it. The app doesn't use this folder |

The demo and the real eye run the same `conversation.js`, `guesser.js` and yes/no code. In the demo, both the pupil and the practice answers are made up, so it shows the conversation, not that the camera works.

**Up and down.** `gaze.js` finds the left and right edges of the iris in each picture, because the lids often hide its top and bottom. It also follows the skin of the cheek and temple. If the head or the phone moves, the skin and the iris move together, and only the difference counts. An answer counts if the eye passes halfway to where that person usually looks, and stays there for 70% of the answer. If the skin can't be matched, the answer is thrown away. It needs no training and no eye model of its own.

**Wrong answers.** A "no" makes a sentence less likely but never impossible, so later answers can undo a mistake. An answer never counts for more than 9 to 1.

**Urgent needs first.** The first question is always about breathing. A yes shows the caregiver "Check them now" straight away. Breathing, suction, pain and chest pain are offered for checking sooner than the rest.

**A way out.** After every 10 answers it asks "Do you want me to stop asking?", for someone whose need isn't in the list.

**Answers that don't agree.** Someone confused or half asleep can give yes and no at random. It offers a sentence only if the answers fit it at least 4 times better than coin flips would.

**The final checks.** Before speaking, it asks "Should I say: ...?" and needs a yes, then "Do you want a different sentence?" and needs a no, then "Should I say it now?" and needs another yes. With near and far, doing nothing looks like a no, so the last check has to be a yes. If the caregiver pauses in the middle, the checks start over.

**Light.** Light shrinks the pupil too, and that looks the same as a yes. If the whole picture gets more than 12% brighter or darker during an answer, the app throws the answer away and asks again. The phone's automatic exposure can hide part of a change, so the room light should still stay steady.

**When it stops by itself.** It pauses instead of guessing if the picture freezes, if the phone's sound stops, if a question couldn't be spoken, or after 3 unreadable answers in a row.

**The eye model.** We trained `engine/eye_model.onnx` on drawn eyes and 585 real eye photos (credits below). On photos of 15 people it had never seen, it was off by 0.013 of the iris size on average. The version trained only on drawn eyes was off by 0.042. AI marked the outlines we measured against, and no person has checked them. It also says how much it doubts each reading, and `engine/pupil.js` skips the doubtful ones, so always replace those two files together.

## What was tested

| Test | Result |
|---|---|
| 3,200 made-up conversations, no misreads | Always found the sentence, usually in 12 answers |
| Same, 10% of answers misread | Usually 19 answers. No wrong sentence was spoken, gave up 7% |
| Same, 20% misread | Usually 26 answers. Wrong sentence 0.5%, gave up 51% |
| "It's hard to breathe", no misreads | 8 answers |
| Nobody answering, but 10% of readings are a false yes | Something was spoken 0.4% of the time |
| Nobody answering, 20% false yes | Something was spoken 3.2% of the time |
| Random yes and no | Something was spoken 22% of the time, mostly "Please stop the questions". Another sentence in about 3% (separate simulation) |
| Whole session with a cartoon eye that shrinks 20% | Right sentence in about 3 minutes, including two pauses |
| Cartoon eye that never shrinks | Refused after practice, as it should |
| Practice replayed on 72 people's recorded resting pupils, with simulated near looks | At a 15% shrink, 85% pass practice and 56% of everyone ends with the right sentence. At 20%, 97% and 85%. With no shrink, 0.4% pass |
| Up/down: whole session with a cartoon eye | Right sentence in 106 seconds, including two pauses |
| Up/down: the head is bumped during every answer, or the eye never moves | No answer counted, then stopped for help |
| Up/down: cartoon eye that can't look down | Refused after practice, and says why |
| Up/down: public medical videos of three people looking up, down and straight (not in this repo, credits below) | See "Up and down on real eyes" |
| Eye hidden halfway | Counted nothing, asked again, then stopped for help |
| Lamp turned on during each answer | Threw out every answer, then stopped for help. With the check off, it read two "no" answers as "yes" |
| Picture freezes, sound stops, pausing, leaving | Paused or stopped cleanly, and counted nothing |
| Two real clips of a dark brown eye as the camera (not in this repo) | Found the eye and circled the pupil, with all three setup checks passing. Yes/no was not tested |
| The same two clips shrunk until the iris was 48 pixels wide, with noise added | Pupil sizes followed the full-size ones (correlation 0.93 or better, off by 0.004 on average). The app asks for 80 pixels, to leave room for blur |

Run `npm install`, then `npx playwright install chromium`. `npm test` checks the logic and `npm run test:camera` plays a full fake-camera session (about 6 minutes). `node tests/iphone.js` copies ways iPhone Safari might misbehave and prints what someone alone would hear. `node tests/browser.js` with `updown`, `bump`, `idle`, `nodown`, `alone`, `breaks`, `refuse`, `close`, `hidden`, `lamp`, `blocked` or `demo` tests the other cases. The 72-person replay came from a separate test that isn't in this folder.

### Up and down on real eyes

We ran `gaze.js` on parts of two published medical videos, and compared it with where the eye was looking in each picture, marked by Claude. Numbers are iris radiuses from the resting place, and 0.3 is the smallest move that can count.

| Person | Up | Straight | Down |
|---|---|---|---|
| Healthy woman, blue eyes | 0.30 to 1.10. Read as up in 25 of 26 pictures | 7 of 8 | -1.53 to -0.50. 29 of 30 |
| Woman with dark brown eyes, who can't look down | 0.37 to 1.04. 20 of 20 | 30 of 34 | not possible for her |
| Man with light eyes, handheld camera | 0.17 to 0.40. 10 of 12 | 4 of 4 | -1.36 to -0.57. 23 of 26 |

None of these 160 pictures was read in the wrong direction. The other 12 were too small a move or couldn't be measured. Both eyes of each person are counted. Pictures where the eye was on its way were skipped, and so were 8 where the man was already looking up in the picture used as his resting place.
Both videos were also used while building `gaze.js`, so this is not an independent test. The eyes were filmed by a doctor's camera, not with this app, and nobody was answering questions.

**When nobody is answering:** on two handheld clips of a dark brown eye looking ahead (not in this repo), 1 of 51 five-second stretches was read as an answer, using the loosest line the app allows. Shifting the picture by 0.6 iris radiuses during each answer, as if the phone was bumped, added no false answers in 102 more.

## Settings you can change

| Choice | Where |
|---|---|
| The name "Look Out Loud" | `index.html` |
| The 34 sentences and 46 questions | `sentences.js` |
| Practice before every session, 12 answers or 24 if it's close, and how clearly near and far must differ | top of `learn.js` |
| How far up or down counts, and how long they must hold it | `GAZE` at the top of `gaze.js` |
| 90% sure before offering a sentence | top of `guesser.js` |
| Stops for help after 3 unreadable answers in a row | top of `conversation.js` |
| An answer is thrown out if the light changes by 12% | top of `camera.js` |
| Demo starts silent | the `sound` checkbox in `index.html` |

## Not known yet

- Whether a person can shrink their pupil on purpose well enough. The practice step is the first real test of that.
- Whether anyone can answer by looking up and down with this app. Only videos of other people were tested. A smooth cheek with no visible texture could make it lose the skin and count nothing.
- Whether it works on an iPhone: camera, sound, speed, and whether the phone gets hot. The setup screen shows the picture size, zoom and speed in small text. If it says "no camera zoom", and the picture is smaller than 4K, the phone has to be closer than 35 cm.
- Whether it works for anyone who is paralyzed. Some people can't change focus, and then this method won't work for them.

It is too slow for emergencies and does not replace a call button.

## Credits and earlier work

Answering through the pupil is not our idea. What we are trying is an ordinary phone camera, dark eyes, and questions that narrow down to a whole sentence. The near and far signal and pupil answers were tested before us:

- Lorenzo Villalobos et al. (2021). When assistive eye tracking fails: Communicating with a brainstem-stroke patient through the pupillary accommodative response. https://doi.org/10.1016/j.bspc.2021.102515
- Stoll et al. (2013). Pupil responses allow communication in locked-in syndrome patients. Current Biology 23(15), R647-R648. https://doi.org/10.1016/j.cub.2013.06.011
- Mathôt et al. (2016). The Mind-Writing Pupil. PLOS ONE 11(2), e0148805. https://doi.org/10.1371/journal.pone.0148805

The eye model also learned from real photos, both sets CC BY 4.0:

- Kwang-Keun Oh, clinic photos of irises. The pupil outlines are ours, fitted by a program. https://doi.org/10.5281/zenodo.4381080
- MyaMashudi, MIREIS. https://doi.org/10.5281/zenodo.15735333

Looking up and down for yes and no is not our idea either. Caregivers already use it with people who have locked-in syndrome: Smith and Delargy (2005), Locked-in syndrome, BMJ 330, 406-409. https://pmc.ncbi.nlm.nih.gov/articles/PMC549115

The up/down tests used these videos, both CC BY, which are not in this repo:

- Lloyd-Smith Sequeira et al. (2017). Clinical Approach to Supranuclear Brainstem Saccadic Gaze Palsies. Frontiers in Neurology 8, 429. https://doi.org/10.3389/fneur.2017.00429
- Friedrich, Schappe et al. (2024). Midbrain lesion-induced disconjugate gaze. Journal of Neurology 271, 2844-2849. https://doi.org/10.1007/s00415-023-12155-6

ONNX Runtime Web 1.31.1 is by Microsoft (MIT, see `engine/LICENSE-onnxruntime.txt`). The font is Figtree (SIL Open Font License). `AI_LOG.md` lists everything we did not write ourselves.
