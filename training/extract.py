"""Step 2: turn each video in recordings/ into two small text files in data/.

    python extract.py

  data/<name>_pupil.csv    time and pupil size (the ratio column), about 15 rows a second
  data/<name>_answers.csv  when each answer started, and whether it was yes or no
  results/<name>_check.jpg pictures to confirm the circle is really on the pupil

The video itself is never needed again after this, and never leaves your laptop.
"""
import csv
import sys
from pathlib import Path
import cv2
import numpy as np
from beeps import find_answers
from tracker import track_video

HERE = Path(__file__).parent


def make_check_picture(pictures, path):
    """Put 12 evenly spaced frames in one picture."""
    chosen = [pictures[int(i)] for i in np.linspace(0, len(pictures) - 1, 12)]
    rows = [np.hstack(chosen[i:i + 3]) for i in range(0, 12, 3)]
    cv2.imwrite(str(path), np.vstack(rows))


def extract(video, data_folder, results_folder):
    print(f"\n{video.name}")
    answers = find_answers(video)
    yes = sum(a == "yes" for _, a in answers)
    print(f"  Heard {len(answers)} answers: {yes} yes, {len(answers) - yes} no")
    if not answers:
        print("  Skipped. Were the beeps loud enough for the phone to hear?")
        return
    rows, pictures = track_video(video)
    if not pictures:
        print("  Skipped. No eye was found in this video.")
        return
    with open(data_folder / f"{video.stem}_pupil.csv", "w", newline="") as f:
        w = csv.DictWriter(f, rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    with open(data_folder / f"{video.stem}_answers.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["seconds", "answer"])
        w.writerows((f"{t:.3f}", a) for t, a in answers)
    make_check_picture(pictures, results_folder / f"{video.stem}_check.jpg")
    print(f"  Pupil found in {np.mean([r['ratio'] is not None for r in rows]):.0%} of frames")
    print(f"  Open results/{video.stem}_check.jpg: the green circle should sit on the pupil")


def main(base=HERE):
    (base / "data").mkdir(exist_ok=True)
    (base / "results").mkdir(exist_ok=True)
    videos = sorted(p for p in (base / "recordings").glob("*") if p.suffix.lower() in (".mov", ".mp4", ".m4v"))
    todo = [v for v in videos if not (base / "data" / f"{v.stem}_answers.csv").exists()]
    if not videos:
        sys.exit("Put your videos in the recordings folder first.")
    if not todo:
        print("Every video is already done. Delete its files in data/ to redo one.")
    for video in todo:
        extract(video, base / "data", base / "results")


if __name__ == "__main__":
    main()
