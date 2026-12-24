# How we trained the models

The app in the folder above uses two models made here: the network that finds the pupil (`../engine/eye_model.onnx`) and the starter yes/no model (copied into `../learn.js`).

Learns to read yes or no from one eye. Looking at something near shrinks the pupil (yes). Looking far leaves it alone (no). A phone films the eye, and this code measures the pupil, collects labeled examples and trains the model.

**Status:** the code works from video to trained model on made-up test sessions. No real labeled session has been recorded yet, so there is no real accuracy number. The app uses a starter model, trained on simulated near looks, and adjusts it during practice.

## Set it up once (Mac)

In Terminal, inside this folder:

```
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python practice.py
```

`practice.py` makes two fake sessions and runs everything on them. It takes about 10 minutes. If it ends with "Saved results/model.json", the setup works. Its scores mean nothing about real eyes. Next time, only the `source` line is needed.

## Record a session (3 minutes)

1. Put the phone on a stand 35 cm from one eye. Use the back camera, **2x, 4K, 30 fps**. Hold your finger on the eye on screen until AE/AF LOCK shows, so focus and brightness stay fixed.
2. Put one lamp to the side. Cover any screen or window your eye can reflect.
3. Hold a finger 15 cm from your eye and leave it there the whole time. Pick a spot on the far wall just above it.
4. Open `record.html` on the laptop and press the three buttons until you know the sounds. Turn the laptop away.
5. Start filming, then press **Start**.
   - One low beep: look far and relax. Blink now.
   - Two high beeps: YES. Look at your finger until the next low beep.
   - One middle beep: NO. Keep looking far.
6. AirDrop the video to the laptop and move it into `recordings/`. Do not trim it.

One session gives 16 answers. Aim for at least 3 sessions per person, on different days or in different light.

## Train

```
python extract.py
python train.py
```

1. Open `results/<name>_check.jpg` first. The green circle should sit on the pupil. If it doesn't, nothing after this can be trusted.
2. Extracting takes about 5 minutes per session on a slow computer. Read the report. **"Can you shrink your pupil on purpose?"** comes first, because the whole idea depends on it.
3. Look at `results/answers.png`. The yes lines should drop and the no lines should stay flat.

## How it works

| File | What it does |
|---|---|
| `record.html` | Plays the beeps in random order |
| `beeps.py` | Finds the beeps in the video's sound. Their pitch is the label |
| `tracker.py` | Finds the iris and pupil, and reports pupil size divided by iris size |
| `../engine/eye_model.onnx` | The neural network that finds the pupil, trained on drawn eyes, real eye photos and photos without an eye |
| `pupil_finder/` | The code that drew the eyes and trained that network |
| `starter_training/` | The code and resting-pupil data that made it |
| `extract.py` | Runs both on every video and saves plain text files |
| `train.py` | Trains the model, tests it and writes the report |
| `../engine/pupil.js` | The same tracker and model for the phone's browser |
| `check_js.py` | Proves that `../engine/pupil.js` and `tracker.py` give the same numbers |
| `practice.py` | Makes fake sessions to test the code |
| `public_check.py` | Tries the training method on a public dataset of real pupils |
| `settings.py` | Numbers the other files share |

**Finding the pupil.** The tracker first finds the iris: it tries many circles and keeps the one with the biggest jump in brightness across its left and right edges. Then a small neural network looks at the iris and marks which pixels are pupil. It learned from thousands of drawn eyes, where the right answer is known exactly, and from 585 real photos of brown eyes. It also says how far off it thinks it may be, and we skip readings it doubts by more than 5 points of iris width. Each size is replaced by the middle value of the 7 frames around it, so one bad frame can't cause a jump. In light eyes the pupil's edge is sharper than the iris's, so the tracker can mistake the pupil for the iris. The network then has a lot of doubt, or the pupil seems to fill the circle. In both cases the tracker searches for the iris again in bigger circles. If `../engine/eye_model.onnx` is missing, the tracker uses circles for the pupil too.

If you ever replace `../engine/eye_model.onnx`, delete everything in `data/`, then run `extract.py` and `train.py` again. The yes/no model has to learn from the same measurements it will see live.

**The yes/no model.** For each answer it takes 4 numbers: how much the pupil changed early, in the middle and late, and the smallest size it reached. All are compared with the 2 seconds before the beep. Logistic regression learns a weight for each number, adds them up and turns the total into a chance of "yes". Below 75% sure, it says "unsure".

**Why not a neural network for yes/no too?** A few dozen answers are enough to learn 5 numbers (4 weights and an offset), not thousands. A bigger model would memorize the examples.

**Why the test is fair.** With two or more recordings, it hides one whole recording, trains on the rest, and tests on the hidden one. Repeat for each recording. The yes/no order is random, so the model can't score well by learning a pattern.

## What we know so far

- **Tracker accuracy:** on 36 held-back frames of two real videos, in points of iris width:

  | | Clear video | Window reflected in the eye |
  |---|---|---|
  | Typical error with the network | 0.8 | 3.0 |
  | Typical error with circles only | 1.4 | 3.9 |
  | Same, ignoring a constant offset: network | 0.6 | 1.0 |
  | Same, ignoring a constant offset: circles only | 1.4 | 2.0 |

  The offset rows matter most, because the yes/no model only uses changes. The first network, trained only on drawings, did about the same on these two videos, but on photos of 15 other people its average error was 4.2 points instead of 1.3.
- **About those checks:** AI placed the circles we compare with, here and on the 15 people. No person has checked them. The two videos are not in this repo.
- **A light-colored eye:** on a 12-second public video of an amber eye it read 181 of 183 frames, and its pupil radius was typically within 3% of a separate measurement. On a second brown-eyed person it found the pupil in 25 of 34 frames. Blue eyes are untested.
- **Timing:** in a public video of one volunteer with near focus marked on screen, the pupil shrank by about 32% within 1.5 seconds and took about 2.5 seconds to open again. That fits our 5-second answer and 6-second rest. That was an infrared camera and one person.
- **Fake sessions:** with a built-in 9 to 23% shrink, it got 32 of 32 right on hidden recordings. With no shrink built in, it got 14 of 32, which is what guessing gives, so the test doesn't invent a result.
- **Normal drift:** in the calm parts of the two real videos, the pupil wandered by up to about 7% on its own. A clear shrink has to beat that, so the cutoff is 10%.
- **False alarms at that cutoff:** it depends on the people. In 20 people resting in one lab, our shrink measure passed 10% in about 2% of five-second stretches. In 112 people resting in another lab it was about 8%, and in 72 people in a third lab about 9%. A 15% cutoff would cut that to about 3%, but it would miss many real, smaller shrinks, so we kept 10%. `train.py` compares yes answers with no answers from the same session, so it can see this happening.
- **Real pupils, different task:** we tried the same training method on 83 people from a public lab dataset, where people either memorized numbers or just listened. On people it had never seen it got 55% right from 5 seconds and 67% from 18 seconds (50% is guessing). A more complex model did no better. So the method finds a real signal, but hard thinking is slow and weak. Near/far looking should be the main signal, with mental math only as a backup.
- **Not known yet:** whether a person can do this reliably on demand, how it does in other light, on other eyes, or for anyone who is paralyzed.

## Training the pupil finder again

Everything runs from inside `pupil_finder/`. It also needs `pip install torch onnx`.

```
python build_dataset.py data/drawn 120000 1        # draw eyes, with exact answers
python build_dataset.py data/check 2000 99
python train.py data/drawn data/check drawn.pt 25  # 25 minutes on drawn eyes only
python prepare_photos.py CLINIC_FOLDER MIREIS_FOLDER
python real_eyes.py train_photos.json data/real 100000 21
python train_mix.py mixed.pt 30 drawn.pt data/drawn:24 data/real:24
```

This is the recipe, not an exact replay: we trained in several rounds, so you will get a similar network, not the same one.

- **The photos are not here**, because they show real people. `prepare_photos.py` cuts them out of the two public sets once you download those. The three `*_photos.json` files say which photos we used and where the iris and pupil are.
- **Who marked them:** a program fitted the pupils in the clinic photos, and AI agents marked the iPhone photos. No person has checked the marks.
- **Split by person:** none of the 15 people in `test_photos.json` (53 photos) was used for training. They come from the same iPhone photo set as 289 of the training photos, all taken with the same phone model (iPhone 13). Expect more error on other phones. Another 125 photos, in `val_photos.json`, were used only for tuning.
- After training we took 1.4 off the pupil output, chosen on the `val_photos.json` people, because it read slightly too big.
- `train_quality.py` adds the part that guesses its own error. It needs the output of `quality_real.py`, which reads rating files we didn't keep here, so those two are only a record of what we ran.

**What didn't help:** two longer runs on a Mac, about 50,000 steps each on drawn and 3D-rendered eyes without real photos. They were off by 0.018 and 0.019 on the 15 people, against 0.013 for the network we used at the time.

**What changed on Dec 24:** in a real try, the app took a black and white shirt for an eye. So we trained the network again, now also on:

- 57,416 cut-outs without an eye, most of them from 2,800 everyday COCO photos. `not-an-eye-photo-credits.csv` lists the photos.
- 205 more eye photos of 49 adults, plus 41 where glare hides the pupil, to teach it doubt. They come from Akturk, Aydemir and Hama Rashid, [zenodo.org/records/6979284](https://zenodo.org/records/6979284), CC BY 4.0. Claude agents marked them, and no person has checked the marks.
- Darker, blurrier and shakier copies, half-closed lids, and eyes squashed as if seen from the side.

None of the 15 test people are in any of these.

| | Before | Now |
|---|---|---|
| Took one of 544 everyday photos for an eye, first guess | 30% | 0.4% |
| Same, if it may guess 12 times | 92% | 1.7% |
| Lost the pupil in 79 photos of 19 new people | 11% | 9% |
| Same photos made dark | 30% | 6% |
| Average error on the 15 people | 0.013 | 0.015 |

It also got worse at two things: it reads more pupils that glare hides, and its readings jitter a little more. In pictures that were darkened and then compressed, as a camera link might do, it kept reading but got the size wrong, so the app refuses dim pictures. Real side views are still hard to measure. `round3/` holds the scripts we ran, in this order: `coco_get.py`, `neg.py make`, `akprep.py`, `real_eyes9.py`, `run7a.sh`, `run8.sh`, `train_quality9.py`. They are a record: they need the photos and our marks, which are not here. The commands above make the earlier network, and the accuracy table further up was measured with it.

## The starter model

We found no public recordings of single near looks from many people, so we built the "yes" answers ourselves. We took real resting pupils from 132 people, shrank them the way one measured near look does, and added a phone camera's jitter and lost frames. Then we trained the same 4-feature model as `train.py`. To make it again, run `python starter_training/make_starter.py` (about 3 minutes).

**On simulated looks**, tested on people it never saw:

| Shrink | Right |
|---|---|
| Mixed, 10 to 35%, with some failed tries and light changes | 84% |
| 10% | 67% |
| 20% | 86% |
| 30% | 90% |
| None (a check that it isn't cheating) | 50% |

**On real recordings of people it never trained on:**

| Recording | It says yes |
|---|---|
| Real near focus, clearly visible target (2 people, 80 tries each) | 82% and 78%, which is right |
| Same people, target almost invisible (40 tries each) | 20% and 12%, which is wrong |
| 72 people resting | 10%, which is wrong |
| 22 people, a white screen appearing | 85%, which is wrong |

Read the first row carefully. A lens forced those two people to focus near, in a lab, with lab glasses. Nobody chose to look near, and no phone was involved. The shape of our simulated looks also came from a video by the same lab, so this test isn't fully independent. We left out 40 tries per person with a faint target, where it said yes 35% and 20% of the time. A simple rule, "the pupil shrank by 10%", did about as well as the model.

We first tested on another set (Hirota, 22 people, targets at 20 cm to 5 m) and took it off this list. Those pupils were not smaller at near than at far, so the drop we measured may come from the display switching instead of near focus.

What this taught us:

- **Light is the biggest danger.** Every model we tried failed on it. That is why the app checks for light changes.
- **Expect about 1 false yes in 10 while resting.** It comes from the pupil's own slow swings. Two in a row happened only about 1% of the time, so important answers should be asked twice.
- **Real near looks are weaker than we assumed.** They shrank the pupil by about 15% on average. Our simulated ones averaged about 22%.
- **More resting people don't help.** The score stops rising after about 10 people. A small neural network was only 1 to 2 points better on simulated looks.
- **Your own answers are enough.** On the two real people, a model trained on just their own first 16 answers scored 84% with phone noise added, against 81% for the starter. That gap is small enough to be luck, but it was also sure enough to answer more often.
- **The two work best together.** The app gets only 12 practice answers, or 24 if it's a close call. In a replay on recorded pupils, a personal model that starts from the starter model got more sentences right than one that starts from nothing (85% against 79%).
- **Answers might not need 5 seconds.** On the real tries, stopping at 3 seconds worked at least as well. People who start slowly would lose out, so we keep 5 seconds until we know how fast our users are.
- **A "no" is weaker than a "yes".** A failed try looks exactly like a no.

## Earlier work

A 2021 case study let one patient with a brainstem stroke answer yes/no by looking near, using an infrared eye tracker. The patient got 8 of 10 questions right, and the pupil shrank by 26% on average. Our difference is an ordinary phone camera and a trained model. Lorenzo Villalobos et al., [doi.org/10.1016/j.bspc.2021.102515](https://doi.org/10.1016/j.bspc.2021.102515).

## Privacy

iPhone videos contain the location where they were filmed. `.gitignore` keeps videos, eye pictures and data out of the repo. Don't remove those lines. This is a student prototype, not a medical device.
