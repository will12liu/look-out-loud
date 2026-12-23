"""Train the starter yes/no model, before you have any recordings of your own.

    python starter_training/make_starter.py

IMPORTANT: the "yes" answers here are SIMULATED. The resting pupils are real
(131 people looking at nothing special), but the near looks are added by the code
below. So the score says how well the model finds a shrink like the ones we made
up. It does not say how well it works on a real person looking near.

How it works:
  1. Take a real resting recording and mark a fake question every 11 seconds.
  2. For half of the questions, shrink the pupil the way a near look does.
  3. Add the problems a phone camera has: jitter, slow errors, lost frames.
  4. Turn each answer into the same 4 features train.py uses, and train the same model.
  5. Test on people the model never saw.
"""
import json
import sys
from pathlib import Path
import numpy as np
from sklearn.model_selection import GroupKFold

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
from settings import ANSWER_SECONDS, MIN_TRACKED, SURE
from train import FEATURES, make_features, new_model

FPS = 15
REST_SECONDS = 6
LIGHT_CHANCE = 0.10      # how often the room gets brighter during a question
ROUNDS = {"apure": 2, "ds008302": 6}   # apure has two eyes per person, so fewer rounds each


def near_look(t, person, rng):
    """How much of the pupil is left at each time. 1 means no change.

    The shape follows one measured near look: it starts after about 0.3 s, is
    smallest at about 1.6 s, and opens a little while the person keeps looking.
    """
    depth = person["depth"] * np.clip(rng.normal(1, 0.25), 0.2, 1.8)
    if rng.random() < person["fails"]:
        depth *= rng.uniform(0, 0.3)                      # a try that barely worked
    start = max(0.2, person["start"] + rng.normal(0, 0.12))
    x = 2 * np.maximum(t - start, 0) / person["speed"]
    shrunk = 1 - (1 + x) * np.exp(-x)                     # a smooth S curve from 0 to 1
    shrunk *= 1 - person["tires"] * np.clip((t - start - 1.5) / 3, 0, 1)
    after = np.maximum(t - ANSWER_SECONDS - 0.5, 0)       # looking far again
    return 1 - min(depth, 0.55) * shrunk * np.exp(-after / person["reopens"])


def light_change(t, rng):
    """A brighter room also shrinks the pupil, faster than a near look does."""
    x = np.maximum(t - rng.uniform(0, 3.5), 0)
    fades = np.clip((ANSWER_SECONDS + 2 - t) / 2, 0, 1)   # back to normal before the next question
    return 1 - rng.uniform(0.05, 0.25) * (1 - np.exp(-x / 0.25)) * fades


def phone_noise(size, rng):
    """Make a clean lab recording look like one from our phone tracker."""
    n = len(size)
    jitter = rng.normal(0, rng.uniform(0.006, 0.03), n)
    slow, memory = np.zeros(n), np.exp(-1 / (2 * FPS))    # errors that last about 2 seconds
    push = rng.normal(0, np.sqrt(1 - memory ** 2), n)
    for i in range(1, n):
        slow[i] = memory * slow[i - 1] + push[i]
    size = size * (1 + jitter + rng.uniform(0.005, 0.035) * slow)
    lost, goal = np.isnan(size), rng.uniform(0.05, 0.30)
    while lost.mean() < goal:                             # blinks and lost frames
        i = rng.integers(n)
        lost[i:i + rng.integers(2, 9)] = True
    size[lost] = np.nan
    smooth = np.full(n, np.nan)                           # the tracker's 7-frame median
    for i in range(3, n - 3):
        part = size[i - 3:i + 4]
        part = part[np.isfinite(part)]
        if len(part) >= 4 and np.isfinite(size[i]):
            smooth[i] = np.median(part)
    return smooth


def session(resting, rng, depth=None):
    """One fake session on one real resting recording: a list of (features, was it a yes)."""
    person = {"depth": rng.uniform(0.10, 0.35) if depth is None else depth, "fails": rng.uniform(0, 0.15),
              "start": rng.uniform(0.25, 1.0), "speed": rng.uniform(0.25, 0.8),
              "tires": rng.uniform(0, 0.45), "reopens": rng.uniform(0.5, 1.6)}
    size = resting.astype(float).copy()
    t = np.arange(len(size)) / FPS
    beeps = np.arange(rng.uniform(2.1, 9), t[-1] - ANSWER_SECONDS, REST_SECONDS + ANSWER_SECONDS)
    yes = rng.permutation(np.arange(len(beeps)) % 2 == 0)
    for beep, is_yes in zip(beeps, yes):
        if is_yes:
            size *= np.where(t >= beep, near_look(t - beep, person, rng), 1)
        if rng.random() < LIGHT_CHANCE:
            size *= np.where(t >= beep, light_change(t - beep, rng), 1)
    size = phone_noise(size, rng)
    return [(make_features(t - beep, size), is_yes) for beep, is_yes in zip(beeps, yes)]


def make_answers(resting, seed, depth=None):
    X, y, people, asked = [], [], [], 0
    for number, (name, trace) in enumerate(resting.items()):
        person = name.split("__")[0]
        for k in range(ROUNDS[person.split("_")[0]]):
            for features, is_yes in session(trace, np.random.default_rng([seed, number, k]), depth):
                asked += 1
                # A change over 60% is lost tracking, not a pupil.
                if features and max(np.abs(features)) < 0.6:
                    X.append(features); y.append(is_yes); people.append(person)
    return np.array(X), np.array(y), np.array(people), asked


def equal_say(people):
    """Weights that give every person the same say, however many answers they have."""
    names, where, count = np.unique(people, return_inverse=True, return_counts=True)
    return len(people) / len(names) / count[where]


def fit(X, y, people):
    return new_model().fit(X, y, logisticregression__sample_weight=equal_say(people))


def test_on_new_people(X, y, people, Xt, yt, peoplet):
    """Train on some people, test on the others, until everybody has been tested."""
    chance = np.full(len(yt), np.nan)
    names = np.unique(people)
    for learn, test in GroupKFold(5).split(names, groups=names):
        a, b = np.isin(people, names[learn]), np.isin(peoplet, names[test])
        chance[b] = fit(X[a], y[a], people[a]).predict_proba(Xt[b])[:, 1]
    return chance


def score(chance, y, people):
    """Average over people, with a 95% range from redrawing which people we got."""
    each = np.array([((chance > 0.5) == y)[people == p].mean() for p in np.unique(people)])
    draws = np.random.default_rng(0).choice(each, (2000, len(each))).mean(axis=1)
    return each.mean(), *np.percentile(draws, [2.5, 97.5])


def main():
    resting = dict(np.load(HERE / "resting_pupils.npz"))
    X, y, people, asked = make_answers(resting, seed=1)
    print(f"{len(y)} usable answers out of {asked} asked, from {len(set(people))} people. Every yes is SIMULATED.\n")
    print("Accuracy on people it never saw, with the 95% range:")
    for label, seed, depth in (("mixed shrinks, 10 to 35%", 2, None), ("no shrink at all (should be 50%)", 3, 0.0),
                               ("10% shrink", 4, 0.10), ("20% shrink", 5, 0.20), ("30% shrink", 6, 0.30)):
        Xt, yt, pt, _ = make_answers(resting, seed, depth)
        chance = test_on_new_people(X, y, people, Xt, yt, pt)
        mean, low, high = score(chance, yt, pt)
        sure = np.maximum(chance, 1 - chance) >= SURE
        print(f"  {label:34} {mean:.0%} ({low:.0%} to {high:.0%}). Sure enough to answer {sure.mean():.0%}, "
              f"and right on {((chance > 0.5) == yt)[sure].mean():.0%} of those.")
        if depth is None:
            simulated = round(float(mean), 3)
    model = fit(X, y, people)
    saved = {"features": FEATURES, "average": model[0].mean_.tolist(), "spread": model[0].scale_.tolist(),
             "weights": model[1].coef_[0].tolist(), "bias": float(model[1].intercept_[0]),
             "sure": SURE, "min_tracked": MIN_TRACKED, "answer_seconds": ANSWER_SECONDS,
             "starter": True, "right_on_simulated": simulated,
             "trained_on": f"{len(y)} answers with simulated near looks on real resting pupils of {len(set(people))} people"}
    (HERE.parent / "starter_model.json").write_text(json.dumps(saved, indent=2) + "\n")
    print("\nSaved starter_model.json")


if __name__ == "__main__":
    main()
