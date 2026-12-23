"""Try the same training method on real pupils from a public dataset.

    python public_check.py folder_with_downloads

Dataset: OpenNeuro ds003838, CC0 (free to use). People either memorized spoken
digits (hard thinking) or just listened to them. That is the "mental math" backup
idea, not near/far looking. A lab eye tracker measured the pupils, not a phone.

For each person s this needs s.ev (their events file) and s.pup, three columns
taken from their pupil file about 15 times a second: time, diameter, confidence
(eye 0, 2D method). Those pupil files are about 2 GB each.
"""
import sys
from pathlib import Path
import numpy as np
from sklearn.model_selection import LeaveOneGroupOut
import train


def load(folder, digits, seconds):
    X, y, people = [], [], []
    for path in sorted(folder.glob("*.pup")):
        t, diameter, confidence = np.loadtxt(path).T
        diameter = np.where(confidence > 0.8, diameter, np.nan)
        for line in path.with_suffix(".ev").read_text().splitlines()[1:]:
            _, start, code = line.split("\t")[:3]
            listened = code == f"5001{digits:02d}"          # first digit, just listening
            memorized = code[:6] == f"6001{digits:02d}"     # first digit, memorizing
            if not (listened or memorized):
                continue
            since = t - float(start)
            near = (since > -3) & (since < seconds + 1)
            since = since[near]
            # train.py expects 5-second answers, so squeeze longer ones onto that scale.
            since = np.where(since > 0, since * 5 / seconds, since)
            features = train.make_features(since, diameter[near])
            if features:
                X.append(features); y.append(memorized); people.append(path.stem)
    return np.array(X), np.array(y), np.array(people)


def balanced(right, y):
    """Average of the score on yes and the score on no, so 50% is always guessing."""
    return (right[y].mean() + right[~y].mean()) / 2


for digits, seconds in ((9, 5), (9, 18), (13, 26)):
    X, y, people = load(Path(sys.argv[1]), digits, seconds)
    chance = np.zeros(len(y))
    for learn, test in LeaveOneGroupOut().split(X, y, people):   # test on a person it never saw
        model = train.new_model().set_params(logisticregression__class_weight="balanced")
        chance[test] = model.fit(X[learn], y[learn]).predict_proba(X[test])[:, 1]
    print(f"{digits} digits, first {seconds} seconds, {len(set(people))} people, {len(y)} tries: "
          f"{balanced((chance > 0.5) == y, y):.0%} right")
