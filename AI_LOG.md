# What we did not write ourselves

The SyntaxHacks rules ask for this list. Add a row whenever something new is used.

| Date | Tool or library | Used for | Notes |
|---|---|---|---|
| Dec 23, 2026 | Claude (Anthropic) | First version of every file here: design, code, sentences, questions, tests, README | The team chose the project, the near/far signal (from earlier research, see README), narrowing down to sentences, and training our own model |
| Dec 23, 2026 | ONNX Runtime Web 1.31.1 (Microsoft, MIT license) | Runs the pupil-finding network in the browser | `engine/ort*` |
| Dec 22 to 23, 2026 | Claude (Anthropic) | Wrote `engine/pupil.js` and the code that drew the eyes and trained `engine/eye_model.onnx` | The network was trained on drawn eyes and 585 real photos (next row). Its layout follows U-Net (Ronneberger et al. 2015) |
| Dec 23, 2026 | 296 clinic photos by Kwang-Keun Oh (doi 10.5281/zenodo.4381080, CC BY 4.0) and 289 iPhone photos from MIREIS by MyaMashudi (doi 10.5281/zenodo.15735333, CC BY 4.0) | Training the eye model | The photos are not in this repo. A program Claude wrote fitted the pupils in the clinic photos, and Claude agents marked the iPhone photos. No person has checked the marks |
| Dec 23, 2026 | 178 more photos from the same two sets by Kwang-Keun Oh and MyaMashudi (CC BY 4.0) | Tuning (125 photos: 81 iPhone, 44 clinic) and the final test (53 iPhone photos of 15 people) | Not used for training. Marked by AI (Claude agents, or a program Claude wrote for the clinic photos), not in this repo |
| Dec 22 to 23, 2026 | PyTorch 2.16.0 | Training the eye model and saving it as ONNX | Not part of the app |
| Dec 23, 2026 | Public video of an amber eye, J Clin Med 2023, PMC10004418, video S1 (CC BY) | Checking the eye model on a light eye | Not in this repo |
| Dec 23, 2026 | Claude subagents | Reviewing the app for bugs, clarity, accessibility and licences, and testing it on WebKit and against made-up iPhone problems | |
| Dec 23, 2026 | Figtree font (Google Fonts, SIL Open Font License) | Text | Loaded from Google |
| Dec 23, 2026 | Playwright (Microsoft, Apache 2.0) | Running the tests | Not part of the app |
| Dec 23, 2026 | Public resting-pupil recordings: APURE, La Rosa et al. (doi 10.5281/zenodo.10497437, CC BY 4.0), 20 people, and OpenNeuro ds008302 (CC0), 112 people | Training the starter model in `learn.js` | We slowed them to 15 readings a second, scaled them and added simulated near looks. The recordings are not in this repo |
| Dec 23, 2026 | Claude (Anthropic) | The starter model and the practice scoring in `learn.js` | |
| Dec 23, 2026 | Claude (Anthropic), Claude Code | Wrote the computer version of the camera page, after our first iPhone try: the iPhone as the Mac's camera, and the questions on the Mac's screen | `camera.js`, `screens.js`, `style.css`, `tests/` |
| Dec 24, 2026 | Claude (Anthropic), Claude Code | Wrote the face check and the hot air balloon screen. The team asked for both after a try on a Mac: the app had taken a shirt for an eye, and there was no sound | `face.js`, `camera.js`, `screens.js` |
| Dec 24, 2026 | MediaPipe Tasks Vision 1.5.0 and its Face Landmarker model (Google, Apache 2.0) | Finding the face and eyes on a computer, in the app | `engine/mediapipe.mjs`, `engine/vision_wasm_internal.*`, `engine/face_landmarker.task` |
| Dec 24, 2026 | Claude (Anthropic) | Trained the eye model again, now also on darker and blurrier copies and on photos without an eye, so other things are less often taken for one | `engine/eye_model.onnx` |
| Dec 24, 2026 | Everyday photos from COCO 2017 (cocodataset.org), by many Flickr photographers, CC BY 2.0, CC BY-SA 2.0 or no known copyright restrictions | Teaching the eye model what is not an eye | The photos are not in this repo. Each one is credited in `training/pupil_finder/not-an-eye-photo-credits.csv` |
| Dec 24, 2026 | 246 photos of adults' eyes by Akturk, Aydemir and Hama Rashid (zenodo.org/records/6979284, CC BY 4.0) | Training the eye model, plus 79 other photos for testing it | The photos are not in this repo. Claude agents marked them. No person has checked the marks |
| Dec 25, 2026 | Claude (Anthropic) | Wrote `circles.js`, the two circles that take turns being bright, and the lesson before practice | The idea is from Mathôt et al. 2016, "The Mind-Writing Pupil" (doi 10.1371/journal.pone.0148805). The code is not theirs |
| Dec 22 to 23, 2026 | Claude (Anthropic) | First version of every file in `training/` | The team chose to train our own model |
| Dec 22 to 23, 2026 | Claude agents | Pupil circles on video frames and on photos of 15 people, used to score the eye model | No person has checked them |
| Dec 22 to 23, 2026 | OpenCV (Apache 2.0), NumPy, SciPy and scikit-learn (BSD), Matplotlib (its own BSD-style license) | Reading video, math, training the yes/no model, charts | Only in `training/` and in experiments |
| Dec 22 to 23, 2026 | imageio-ffmpeg (BSD), which includes FFmpeg (LGPL/GPL) | Reading the beeps in recordings and making fake test videos | Only in `training/` |
| Dec 22 to 23, 2026 | ONNX (Apache 2.0) and ONNX Runtime for Python (MIT) | Saving and running the eye model | Only in `training/` |
| Dec 23, 2026 | Single near-focus tries, Maharjan et al. 2026 (doi 10.5281/zenodo.18112146, CC BY 4.0), 2 people | Testing the starter model | Not used for training, not in this repo |
| Dec 23, 2026 | Resting pupils, Lloyd et al. 2023 (doi 10.5061/dryad.7m0cfxpzn, CC0), 72 people | Counting false yes answers, and the practice replay in the README | Not used for training, not in this repo |
| Dec 23, 2026 | Light and pupil recordings, PsPM-AOB_UW (zenodo.org/records/8239465, CC BY 4.0), 22 people | Checking whether light fools the starter model. It does | Not in this repo |
| Dec 23, 2026 | Pupils during a memory task, Pavlov et al. 2022 (OpenNeuro ds003838, CC0), 83 people | Testing hard thinking as a backup signal | Too weak to use. Not in this repo |
| Dec 23, 2026 | Near and far pupil recordings, Hirota (zenodo.org/records/7812568, CC BY 4.0), 22 people | Tried as a test set, then dropped | The pupils weren't smaller at near. Not in this repo |
| Dec 23, 2026 | Marked near-focus video, Maharjan et al., Cell Reports, PMC13036644, video S1 (CC BY-NC-ND) | Timing. The shape of our simulated near looks comes from measuring it | Never copy or show the video |
| Dec 23, 2026 | Public video of a brown-eyed man, PMC13812808, video 1 (CC BY) | Checking the eye model on a second person | Not in this repo |
| Dec 23, 2026 | PupilSense (MIT) with Detectron2 (Apache 2.0) | Comparing with our own pupil finder | Not used in the app |
| Dec 23, 2026 | MediaPipe Face Landmarker (Google, Apache 2.0) | Finding the eyes in photos and test videos | Not used in the app |
| Dec 23, 2026 | Blender, and SyntheticEyes by Harshit Aryan and Aryan Kalra (MIT), which includes the Google GNM head (Apache 2.0), MakeHuman skins (CC0) and pore detail from "Infinite, 3D Head Scan" by Lee Perry-Smith, www.triplegangers.com (CC BY 3.0) | 3D eyes for training experiments | No clear gain, so the model in the app doesn't use them |

Papers we used: U-Net (Ronneberger et al. 2015) for the network's layout, Claude wrote the code. Mathôt et al. 2016, who let people write with their pupils. Lorenzo Villalobos et al. 2021 for the near look and for 10% as a useful cutoff.
