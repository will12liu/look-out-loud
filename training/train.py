"""Step 3: train the model that turns pupil size over time into yes, no or unsure.

    python train.py

It prints a report, saves a picture of every answer to results/answers.png, and
saves the trained model to results/model.json for the app.

How it works:
  1. Around each answer, compare the pupil with its size just before the beep.
  2. Boil that down to 4 numbers (called features).
  3. Logistic regression learns how much each number counts toward "yes".
  4. Test it only on answers it did not see while learning. Testing on answers
     it already saw would be like grading a quiz with the answer key open.
"""
import csv
import json
import sys
from math import comb
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import LeaveOneGroupOut, LeaveOneOut
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from settings import ANSWER_SECONDS, CLEAR_SHRINK, MIN_TRACKED, SURE

HERE = Path(__file__).parent

FEATURES = [
    "change at 0.5 to 1.5 s",
    "change at 1.5 to 3 s",
    "change at 3 to 5 s",
    "smallest size reached",
]


def read_csv(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def average(t, size, start, end):
    """Median pupil size between two times. The median ignores odd single frames."""
    part = size[(t >= start) & (t < end)]
    part = part[np.isfinite(part)]
    return np.median(part) if len(part) else np.nan


def make_features(t, size):
    """t is seconds since the beep. Returns the 4 features, or None if too messy.

    Every feature is a change relative to the size before the beep, so -0.15
    means "15% smaller". That way eyes of any size can share one model.
    """
    window = (t >= -2) & (t < ANSWER_SECONDS)
    if window.sum() == 0 or np.isfinite(size[window]).mean() < MIN_TRACKED:
        return None
    before = average(t, size, -2, 0.2)       # the pupil needs 0.2 s or more to react
    change = size / before - 1
    during = change[(t >= 0.5) & (t < ANSWER_SECONDS)]
    during = during[np.isfinite(during)]
    if len(during) == 0:
        return None
    values = [average(t, change, 0.5, 1.5), average(t, change, 1.5, 3),
              average(t, change, 3, ANSWER_SECONDS), np.percentile(during, 10)]
    return values if np.all(np.isfinite(values)) else None


def load_answers(data_folder):
    """Every usable answer from every recording, plus how many were unusable."""
    answers, unusable = [], 0
    for path in sorted(data_folder.glob("*_answers.csv")):
        name = path.name.removesuffix("_answers.csv")
        rows = read_csv(data_folder / f"{name}_pupil.csv")
        t = np.array([float(r["t_sec"]) for r in rows])
        size = np.array([float(r["ratio"]) if r["ratio"] else np.nan for r in rows])
        for row in read_csv(path):
            since = t - float(row["seconds"])
            features = make_features(since, size)
            if features is None:
                unusable += 1
                continue
            near = (since >= -2) & (since < ANSWER_SECONDS)
            answers.append({"recording": name, "yes": row["answer"] == "yes", "features": features,
                            "t": since[near], "change": size[near] / average(since, size, -2, 0.2) - 1})
    return answers, unusable


def new_model():
    # StandardScaler puts all features on the same scale. LogisticRegression gives
    # each one a weight, adds them up, and turns the total into a chance of "yes".
    return make_pipeline(StandardScaler(), LogisticRegression())


def test_on_unseen(X, y, recordings):
    """The chance of "yes" for every answer, from a model that never saw it."""
    if len(set(recordings)) > 1:
        # Hide one whole recording at a time: the closest thing to a new day.
        splits, how = LeaveOneGroupOut().split(X, y, recordings), "a recording it never saw"
    else:
        splits, how = LeaveOneOut().split(X, y), "answers it never saw, but from the same recording"
    chance = np.full(len(y), np.nan)
    for learn, test in splits:
        if len(set(y[learn])) < 2:
            sys.exit("Each training group needs both yes and no answers. Record another session.")
        chance[test] = new_model().fit(X[learn], y[learn]).predict_proba(X[test])[:, 1]
    return chance, how


def luck(right, total):
    """The chance of getting at least this many right by flipping a coin."""
    return sum(comb(total, k) for k in range(right, total + 1)) / 2 ** total


def control_report(X, y, recordings):
    """Can this person shrink their pupil on purpose? Needs no trained model."""
    shrank = X[:, 1:3].mean(axis=1) < -CLEAR_SHRINK     # average change from 1.5 to 5 s
    lines = ["CAN YOU SHRINK YOUR PUPIL ON PURPOSE?"]
    for name in dict.fromkeys(recordings):
        here = recordings == name
        lines.append(f"  {name}: {shrank[here & y].sum()} of {(here & y).sum()} yes answers shrank clearly, "
                     f"and so did {shrank[here & ~y].sum()} of {(here & ~y).sum()} no answers")
    hit, false = shrank[y].mean(), shrank[~y].mean()
    if hit >= 0.85 and false <= 0.15:
        verdict = "YES. It shrinks when you look near and stays put when you don't."
    elif hit - false >= 0.4:
        verdict = "PARTLY. There is a real difference, but not on every try. Practice and record again."
    else:
        verdict = "NOT SHOWN. Look at the check picture first. If the circles are right, try mental math instead."
    return lines + [f"  {verdict}", f"  (Clear means at least {CLEAR_SHRINK:.0%} smaller than just before the beep.)"]


def draw_answers(answers, path):
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.2), sharey=True)
    for ax, wanted, title, color in ((axes[0], True, "YES: looked near", "#2a78d6"),
                                     (axes[1], False, "NO: kept looking far", "#d9622b")):
        group = [a for a in answers if a["yes"] == wanted]
        grid = np.arange(-2, ANSWER_SECONDS, 0.1)
        curves = []
        for a in group:
            ax.plot(a["t"], 100 * a["change"], color=color, alpha=0.25, linewidth=1)
            ok = np.isfinite(a["change"])
            curves.append(np.interp(grid, a["t"][ok], 100 * a["change"][ok]))
        ax.plot(grid, np.median(curves, axis=0), color=color, linewidth=3)
        ax.axhline(0, color="#888", linewidth=0.8)
        ax.axvline(0, color="#888", linewidth=0.8)
        ax.set_title(f"{title} ({len(group)} answers)", loc="left")
        ax.set_xlabel("seconds after the beep")
        ax.spines[["top", "right"]].set_visible(False)
    axes[0].set_ylabel("pupil size change (%)")
    axes[0].set_ylim(-50, 30)
    fig.text(0.99, 0.01, "Thin lines: single answers. Thick line: the middle answer.", ha="right", fontsize=8, color="#555")
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(path, dpi=130)
    plt.close(fig)


def main(base=HERE):
    answers, unusable = load_answers(base / "data")
    if not answers:
        sys.exit("No answers yet. Run extract.py first.")
    X = np.array([a["features"] for a in answers])
    y = np.array([a["yes"] for a in answers])
    recordings = np.array([a["recording"] for a in answers])
    if min(y.sum(), (~y).sum()) < 3:
        sys.exit(f"Only {y.sum()} yes and {(~y).sum()} no answers are usable. Record at least one full session.")

    chance, how = test_on_unseen(X, y, recordings)
    right = (chance > 0.5) == y
    sure = np.maximum(chance, 1 - chance) >= SURE
    lines = [f"{len(answers)} answers from {len(set(recordings))} recording(s): {y.sum()} yes, {(~y).sum()} no. "
             f"{unusable} more had too many blinks or lost frames.", ""]
    lines += control_report(X, y, recordings)
    lines += ["", f"HOW GOOD IS THE MODEL? (tested on {how})",
              f"  Forced to choose: {right.sum()} of {len(y)} right ({right.mean():.0%}). Guessing gets about 50%.",
              f"  Chance a coin would do this well: {luck(right.sum(), len(y)):.2g}"]
    if sure.any():
        lines.append(f"  Allowed to say unsure: it answered {sure.sum()} of {len(y)} and got {right[sure].mean():.0%} of those right.")
    else:
        lines.append(f"  Allowed to say unsure: it was never {SURE:.0%} sure of anything.")
    if len(set(recordings)) == 1:
        lines.append("  Only one recording so far. Make another on a different day before you trust this number.")
    if len(y) < 40:
        lines.append(f"  {len(y)} answers is a small test, so expect this to move by 10 points or more.")

    # The saved model learns from everything. The scores above came from models
    # that had less to learn from, so they are an honest guess at how it does.
    model = new_model().fit(X, y)
    scaler, regression = model[0], model[1]
    lines += ["", "WHAT IT LEARNED (negative means: smaller pupil, more likely yes)"]
    lines += [f"  {w:+.2f}  {name}" for name, w in zip(FEATURES, regression.coef_[0])]
    saved = {"features": FEATURES, "average": scaler.mean_.tolist(), "spread": scaler.scale_.tolist(),
             "weights": regression.coef_[0].tolist(), "bias": float(regression.intercept_[0]),
             "sure": SURE, "min_tracked": MIN_TRACKED, "answer_seconds": ANSWER_SECONDS,
             "trained_on": len(y), "right_on_unseen": round(float(right.mean()), 3)}
    (base / "results").mkdir(exist_ok=True)
    (base / "results" / "model.json").write_text(json.dumps(saved, indent=2))
    draw_answers(answers, base / "results" / "answers.png")
    report = "\n".join(lines)
    (base / "results" / "report.txt").write_text(report + "\n")
    print(report)
    print("\nSaved results/model.json, results/report.txt and results/answers.png")
    return saved


if __name__ == "__main__":
    main()
