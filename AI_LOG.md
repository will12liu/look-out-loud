# What we did not write ourselves

The SyntaxHacks rules ask for this list. Add a row whenever something new is used.

| Date | Tool or library | Used for | Notes |
|---|---|---|---|
| Dec 23, 2026 | Claude (Anthropic) | First version of every file here: design, code, sentences, questions, tests, README | The team chose the project, the near/far signal (from earlier research, see README), narrowing down to sentences, and training our own model |
| Dec 23, 2026 | ONNX Runtime Web 1.31.1 (Microsoft, MIT license) | Runs the pupil-finding network in the browser | `engine/ort*` |
| Dec 22 to 23, 2026 | Claude (Anthropic) | Wrote `engine/pupil.js` and the code that drew the eyes and trained `engine/eye_model.onnx` | The network was trained on drawn eyes and 585 real photos (next row). Its layout follows U-Net (Ronneberger et al. 2015) |
| Dec 23, 2026 | 296 clinic photos by Kwang-Keun Oh (doi 10.5281/zenodo.4381080, CC BY 4.0) and 289 iPhone photos from MIREIS by MyaMashudi (doi 10.5281/zenodo.15735333, CC BY 4.0) | Training the eye model | The photos are not in this repo. A program Claude wrote fitted the pupils in the clinic photos, and Claude agents marked the iPhone photos. No person has checked the marks |
| Dec 22 to 23, 2026 | PyTorch 2.16.0 | Training the eye model and saving it as ONNX | Not part of the app |
| Dec 23, 2026 | Public video of an amber eye, J Clin Med 2023, PMC10004418, video S1 (CC BY) | Checking the eye model on a light eye | Not in this repo |
| Dec 23, 2026 | Claude subagents | Reviewing the app for bugs, clarity, accessibility and licences, and testing it on WebKit and against made-up iPhone problems | |
| Dec 23, 2026 | Figtree font (Google Fonts, SIL Open Font License) | Text | Loaded from Google |
| Dec 23, 2026 | Playwright (Microsoft, Apache 2.0) | Running the tests | Not part of the app |
| Dec 23, 2026 | Public resting-pupil recordings: APURE, La Rosa et al. (doi 10.5281/zenodo.10497437, CC BY 4.0), 20 people, and OpenNeuro ds008302 (CC0), 112 people | Training the starter model in `learn.js` | We slowed them to 15 readings a second, scaled them and added simulated near looks. The recordings are not in this repo |
| Dec 23, 2026 | Claude (Anthropic) | The starter model and the practice scoring in `learn.js` | |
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
| Dec 23, 2026 | Claude (Anthropic) | Wrote the up/down way of answering: `gaze.js`, `signals.js`, its screens, demo and tests | The team asked whether the app could follow where someone looks |
| Dec 23, 2026 | Two published medical videos (CC BY, doi 10.3389/fneur.2017.00429 and doi 10.1007/s00415-023-12155-6) | Building and testing `gaze.js` on real eyes | Not in this repo. Claude marked where the eyes were looking |
| Dec 23, 2026 | Claude (Anthropic) | Wrote answering by closing the eyes and "Find out for me": `blink.js`, and changes in `gaze.js`, `camera.js`, `screens.js`, `demo.js` and the tests | William asked for more work on the app. Claude suggested these two |
| Dec 23, 2026 | Claude subagents | Marked where eyes looked and when they closed in the videos below, and reviewed the new code for bugs twice | No person has checked the marks |
| Dec 23, 2026 | 16 more published articles with medical videos (all CC BY, listed at the end of `README.md`) | Tuning and testing `gaze.js` and `blink.js` on real eyes | Not in this repo |

Papers we used: U-Net (Ronneberger et al. 2015) for the network's layout, with the code written from scratch. Lorenzo Villalobos et al. 2021 for the near look and for 10% as a useful cutoff.
