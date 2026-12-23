# What we did not write ourselves

The SyntaxHacks rules ask for this list. Add a row whenever something new is used.

| Date | Tool or library | Used for | Notes |
|---|---|---|---|
| Dec 23, 2026 | Claude (Anthropic) | First version of every file here: design, code, sentences, questions, tests, README | The team chose the project, the near/far signal (from earlier research, see README), narrowing down to sentences, and training our own model |
| Dec 23, 2026 | ONNX Runtime Web 1.31.1 (Microsoft, MIT license) | Runs the pupil-finding network in the browser | `engine/ort*` |
| Dec 22 to 23, 2026 | Claude (Anthropic) | Wrote `engine/pupil.js` and the code that drew the eyes and trained `engine/eye_model.onnx` | The network was trained on drawn eyes and 585 real photos (next row). Its layout follows U-Net (Ronneberger et al. 2015) |
| Dec 23, 2026 | 296 clinic photos with pupil outlines by Kwang-Keun Oh (doi 10.5281/zenodo.4381080, CC BY 4.0) and 289 iPhone photos from MIREIS by MyaMashudi (doi 10.5281/zenodo.15735333, CC BY 4.0) | Training the eye model | The photos are not in this repo |
| Dec 22 to 23, 2026 | PyTorch 2.16.0 | Training the eye model and saving it as ONNX | Not part of the app |
| Dec 23, 2026 | Public video of an amber eye, J Clin Med 2023, PMC10004418, video S1 (CC BY) | Checking the eye model on a light eye | Not in this repo |
| Dec 23, 2026 | Claude subagents | Reviewing the app for bugs, clarity, accessibility and licences, and testing it on WebKit and against made-up iPhone problems | |
| Dec 23, 2026 | Figtree font (Google Fonts, SIL Open Font License) | Text | Loaded from Google |
| Dec 23, 2026 | Playwright (Microsoft, Apache 2.0) | Running the tests | Not part of the app |
| Dec 23, 2026 | Public resting-pupil recordings: APURE, La Rosa et al. (doi 10.5281/zenodo.10497437, CC BY 4.0), 20 people, and OpenNeuro ds008302 (CC0), 112 people | Training the starter model in `learn.js` | We slowed them to 15 readings a second, scaled them and added simulated near looks. The recordings are not in this repo |
| Dec 23, 2026 | Claude (Anthropic) | The starter model and the practice scoring in `learn.js` | |
| Dec 23, 2026 | Claude (Anthropic) | Wrote the up/down way of answering: `gaze.js`, `signals.js`, its screens, demo and tests | The team asked whether the app could follow where someone looks |
| Dec 23, 2026 | Two published medical videos (CC BY, doi 10.3389/fneur.2017.00429 and doi 10.1007/s00415-023-12155-6) | Building and testing `gaze.js` on real eyes | Not in this repo. Claude marked where the eyes were looking |
