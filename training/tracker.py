"""Find the iris and the pupil in a video frame, and measure pupil size.

The idea: a circle's edge is a place where brightness jumps.
  1. The iris is dark and has white on its left and right. Find that first.
  2. The pupil is a slightly darker circle inside the iris. If
     ../engine/eye_model.onnx is there, a small neural network colors in the pupil. If not, try
     many circles and keep the one with the biggest jump across its edge.
  3. One frame can be fooled by a reflection, so use its neighbors too.
  4. Report pupil radius / iris radius. A ratio does not change when the
     phone moves closer or farther, but a size in pixels would.
"""
from pathlib import Path
import cv2
import numpy as np

IRIS_R = 90             # every eye is resized so its iris radius is about this
HALF = 170              # half the width of the square cut out around the eye
SEARCH_WIDTH = 240      # the whole frame is shrunk to this width to find the eye

# Angles in degrees, 0 = right, 90 = down. Eyelids cover the top and bottom of
# the iris, so its edge is only checked on the left and right.
IRIS_ANGLES = np.radians(np.r_[-35:46:5, 135:216:5])
LEFT_SIDE = np.cos(IRIS_ANGLES) < 0
PUPIL_ANGLES = np.radians(np.arange(0, 360, 6))

# Every pupil circle we try, measured in iris radii so all frames can be compared.
SIZES = np.arange(0.20, 0.721, 0.01)
# A real pupil sits almost at the middle of the iris, so only look close to it.
OFFSETS = np.array([(x, y) for y in np.arange(-0.08, 0.081, 0.02)
                    for x in np.arange(-0.08, 0.081, 0.02)])


# ---- The neural network ----
MODEL_FILE = Path(__file__).parent.parent / "engine" / "eye_model.onnx"   # the copy the app uses
network = None
DOUBT = 0.05       # a reading the network doubts more than this is not used
if MODEL_FILE.exists():
    import onnxruntime
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    network = onnxruntime.InferenceSession(str(MODEL_FILE), options, providers=["CPUExecutionProvider"])


def network_pupil(crop, ix, iy, ir):
    """Ask the network for the pupil: its center (in iris radii), its size, and
    its doubt, which is how far off the network thinks its own size may be.

    The network gives every pixel a chance of being iris and of being pupil.
    Counting the likely pixels gives both areas, and area = pi * radius squared.
    """
    # Take 256 x 256 pixels around the iris and average each 2 x 2 block.
    ys = np.clip(np.arange(-128, 128) + round(iy), 0, 2 * HALF - 1)
    xs = np.clip(np.arange(-128, 128) + round(ix), 0, 2 * HALF - 1)
    area = crop[np.ix_(ys, xs)].astype(np.float32)
    small = area.reshape(128, 2, 128, 2, 3).mean(axis=(1, 3)) / 255
    image = small[:, :, ::-1].transpose(2, 0, 1)[None]       # red first, colors before rows
    chances, doubt = network.run(["iris_pupil", "expected_error"], {"image": np.ascontiguousarray(image)})
    iris, pupil = chances[0] > 0.5
    if iris.sum() < 1000 or pupil.sum() < 40:
        return None
    y, x = np.nonzero(pupil)
    center = ((2 * x.mean() + 0.5 - 127.5) / ir, (2 * y.mean() + 0.5 - 127.5) / ir)
    return {"center": center, "size": float(np.sqrt(pupil.sum() / iris.sum())), "doubt": float(doubt[0])}


def circle_points(distances, angles):
    """Points at every given distance and angle from a center, for radius 1."""
    d, a = np.meshgrid(distances, np.radians(angles))
    return np.c_[(d * np.cos(a)).ravel(), (d * np.sin(a)).ravel()]


# Where to look when testing a possible iris: inside it, and on its left and right.
INSIDE = circle_points([0.3, 0.6, 0.85], np.arange(0, 360, 30))
RIGHT = circle_points([1.15, 1.35], [-20, -10, 0, 10, 20])
LEFT = RIGHT * [-1, 1]


def find_eye(frame):
    """Search the whole frame. Returns (x, y, radius) of the iris, or None."""
    scale = SEARCH_WIDTH / frame.shape[1]
    small = cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return find_eye_small(small, scale)


def find_eye_small(small, scale):
    # The green channel makes skin darker than the white of the eye.
    green = cv2.blur(small[:, :, 1], (3, 3)).astype(np.float32)
    height, width = green.shape
    best_score, best = 35, None
    for r in range(8, 46, 2):
        edge = int(1.4 * r) + 1                  # stay far enough from the border
        ys, xs = np.mgrid[edge:height - edge:3, edge:width - edge:3]
        if ys.size == 0:
            continue

        def brightness(points):
            total = np.zeros(ys.shape, np.float32)
            for dx, dy in points:
                total += green[ys + int(np.floor(dy * r + 0.5)), xs + int(np.floor(dx * r + 0.5))]
            return total / len(points)

        # Both sides must be bright, so use the darker of the two sides.
        score = np.minimum(brightness(LEFT), brightness(RIGHT)) - brightness(INSIDE)
        i = np.unravel_index(score.argmax(), score.shape)
        if score[i] > best_score:
            best_score, best = score[i], (xs[i] / scale, ys[i] / scale, r / scale)
    return best


def cut_out(frame, eye):
    """Cut a square around the eye, resized so the iris radius is IRIS_R."""
    x, y, r = eye
    s = IRIS_R / r
    # Work on just the area around the eye, because a whole 4K frame is slow.
    pad = int(HALF / s) + 10
    left, top = max(0, int(x) - pad), max(0, int(y) - pad)
    area = frame[top:int(y) + pad, left:int(x) + pad]
    if s < 0.7:  # shrinking a lot: blur first so noise does not turn into dots
        area = cv2.blur(area, (int(1 / s), int(1 / s)))
    move = np.float32([[s, 0, HALF - s * (x - left)], [0, s, HALF - s * (y - top)]])
    return cv2.warpAffine(area, move, (2 * HALF, 2 * HALF), flags=cv2.INTER_LINEAR)


def edge_jumps(image, centers, radii, angles, gap):
    """How much brighter it gets when stepping out across a circle's edge.

    Returns the jump for every center, angle and radius, and which pixels it used.
    """
    r = np.asarray(radii)[None, None, :]
    cos, sin = np.cos(angles)[None, :, None], np.sin(angles)[None, :, None]

    def pixels(distance):
        x = np.floor(centers[:, 0, None, None] + cos * distance + 0.5).astype(int)
        y = np.floor(centers[:, 1, None, None] + sin * distance + 0.5).astype(int)
        return np.clip(y, 0, image.shape[0] - 1), np.clip(x, 0, image.shape[1] - 1)

    outside, inside = pixels(r + gap), pixels(r - gap)
    return image[outside] - image[inside], outside, inside


def find_iris(green, reach=40):
    """The iris circle in the cut-out picture: roughly first, then finely."""
    x = y = HALF
    radii = np.arange(int(IRIS_R * 0.8), int(IRIS_R * 1.25), 3)
    for reach, step in ((reach, 8), (8, 2)):
        d = np.arange(-reach, reach + 1, step)
        centers = np.array([(x + dx, y + dy) for dy in d for dx in d], float)
        jump, _, _ = edge_jumps(green, centers, radii, IRIS_ANGLES, 5)
        # The left and the right edge must both be there, so score the weaker one.
        # The median means most of the edge has to agree, not one bright spot.
        score = np.minimum(np.median(jump[:, LEFT_SIDE], axis=1),
                           np.median(jump[:, ~LEFT_SIDE], axis=1))
        i, j = np.unravel_index(np.argmax(score), score.shape)
        x, y = centers[i]
        found = radii[j]
        radii = np.arange(found - 5, found + 6)  # the second round only looks near the first answer
    return x, y, found, score[i, j]


def measure(frame, eye, reach=40):
    """Look at one frame, starting from where the eye was last seen.

    Returns the iris and a score for every pupil circle we might pick,
    or None if the eye is closed, blurred or gone.
    """
    crop = cut_out(frame, eye)
    blurred = cv2.GaussianBlur(crop, (0, 0), 2.5).astype(np.float32)
    green, red = blurred[:, :, 1], blurred[:, :, 2]
    ix, iy, ir, iris_edge = find_iris(green, reach)
    if iris_edge < (15 if network else 25):      # the network double-checks, so it can be less strict
        return None

    yy, xx = np.mgrid[0:2 * HALF, 0:2 * HALF]
    inside_iris = np.hypot(xx - ix, yy - iy) < 0.92 * ir
    typical = np.median(red[inside_iris])
    if np.mean(red[inside_iris] > typical + 45) > 0.35:  # mostly skin: eye is closing
        return None
    back = eye[2] / IRIS_R                       # from the cut-out back to the frame
    result = {"iris_edge": iris_edge, "iris": (ix, iy, ir), "crop": crop,
              "eye": (eye[0] + (ix - HALF) * back, eye[1] + (iy - HALF) * back, ir * back)}
    if network:
        pupil = network_pupil(crop, ix, iy, ir)
        return {**result, **pupil} if pupil else None

    # No network, so score circles. Mark pixels that would fool us first:
    # reflections, eyelid and lashes.
    bad = ((red > typical + 28) | ~inside_iris).astype(np.uint8)
    bad = cv2.dilate(bad, np.ones((9, 9), np.uint8)).astype(bool)

    # Score every pupil circle. Red light shows a brown iris best.
    centers = np.array([ix, iy]) + OFFSETS * ir
    jump, outside, inside = edge_jumps(red, centers, SIZES * ir, PUPIL_ANGLES, 4)
    ok = ~(bad[outside] | bad[inside])
    seen = ok.mean(axis=1)                       # how much of the edge is visible
    # Limit each jump, so one strong reflection cannot win on its own.
    average = (np.clip(jump, -12, 12) * ok).sum(axis=1) / np.maximum(ok.sum(axis=1), 1)
    scores = np.where(seen > 0.3, average * np.sqrt(seen), 0)

    return {**result, "scores": scores.astype(np.float32)}


def smoothest_sizes(scores, jump_cost=0.6):
    """Pick one pupil size per frame so that the whole path makes sense.

    This is dynamic programming. best[s] is the best total score of any path
    that ends at size s. Moving between sizes from one frame to the next costs
    points, so a one-frame mistake loses to a path that stays on the pupil.
    """
    n = len(SIZES)
    steps = np.abs(np.arange(n)[:, None] - np.arange(n)[None, :])
    cost = jump_cost * np.maximum(steps - 1, 0)  # a change of 0.01 per frame is free
    best = np.zeros(n)
    came_from = []
    for row in scores:
        total = best[None, :] - cost             # total[s, p]: at s now, at p before
        previous = total.argmax(axis=1)
        came_from.append(previous)
        best = total.max(axis=1) + row
    path = [int(best.argmax())]
    for previous in reversed(came_from[1:]):
        path.append(int(previous[path[-1]]))
    return path[::-1]


def believable(m):
    """In a real eye, the pupil is well inside the iris and near its middle."""
    return m is not None and m["size"] < 0.7 and np.hypot(*m["center"]) < 0.2 and m["doubt"] < DOUBT


def measure_iris(frame, eye, reach=40):
    """measure(), plus a check that the circle it found really is the iris.

    In light eyes the pupil's edge is sharper than the iris's, so the pupil can be
    mistaken for the iris. The network then has a lot of doubt, or finds a pupil
    that fills the circle. So look for the iris again in bigger circles around it.
    The answer says to keep the search short next time (reach 8), so it stays on
    the real iris.
    """
    m = measure(frame, eye, reach)
    if m:
        m["reach"] = reach
    if not network or m is None or believable(m):
        return m
    x, y, r = m["eye"]
    tries = [measure(frame, (x, y, r * k), reach=8) for k in (1.6, 2.1, 2.8)]
    tries = [t for t in tries if believable(t)]
    return {**min(tries, key=lambda t: t["doubt"]), "reach": 8} if tries else None


def new_state():
    return {"eye": None, "reach": 40, "lost": 0, "count": 0}


def step(frame, state, fps=15):
    """Measure the next frame, and remember where the eye is for the one after."""
    m = measure_iris(frame, state["eye"], state["reach"]) if state["eye"] else None
    # Once a second, or when the eye is lost, search the whole frame again.
    # Switch only if that gives a sharper iris edge.
    if state["count"] % fps == 0 or state["lost"] > fps // 2:
        fresh = find_eye(frame)
        again = measure_iris(frame, fresh) if fresh else None
        if again and (m is None or again["iris_edge"] > m["iris_edge"] + 5):
            m = again
    if m:
        state["eye"], state["reach"], state["lost"] = m["eye"], m["reach"], 0
    else:
        state["lost"] += 1
    state["count"] += 1
    return m


def track_video(path, fps=15, picture_every=45):
    """Measure a whole video about `fps` times a second.

    Returns (rows, pictures). Each row is a dictionary with frame, t_sec, cx, cy,
    iris_r, pupil_r (pixels), ratio and conf. ratio is None when there is no reading.
    """
    video = cv2.VideoCapture(str(path))
    if not video.isOpened():
        raise SystemExit(f"Could not open {path}")
    every = max(1, round((video.get(cv2.CAP_PROP_FPS) or 30) / fps))
    state, n, found = new_state(), -1, []
    while video.grab():
        n += 1
        if n % every:
            continue
        t = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
        ok, frame = video.retrieve()
        if not ok:
            continue
        if len(found) % (fps * 20) == 0 and found:
            print(f"  {t:5.0f} seconds done", flush=True)
        m = step(frame, state, fps)
        if m and len(found) % picture_every:
            del m["crop"]                        # keep memory use low
        found.append((n, t, m))
    video.release()
    return choose_pupils(found)


def choose_pupils(found):
    """Use all frames together to decide where the pupil is in each one."""
    good = [m for _, _, m in found if m]
    if not good:                                 # no eye anywhere: every row is empty
        print("  No eye was found in this video.")
        return make_rows(found, [None] * len(found), [0.0] * len(found))
    # The phone is on a stand, so the iris keeps its size. A very different size
    # means the phone was being moved or the tracker was looking at something else.
    usual = np.median([m["eye"][2] for m in good])
    found = [(n, t, m if m and 0.75 < m["eye"][2] / usual < 1.33 else None) for n, t, m in found]
    good = [m for _, _, m in found if m]
    if network:
        return make_rows(found, *steady_sizes(found))
    # Every frame votes for a center. The pupil's true center wins most often.
    votes = np.mean([m["scores"].max(axis=1) for m in good], axis=0)
    center = OFFSETS[votes.argmax()]
    near = np.hypot(*(OFFSETS - center).T) < 0.035
    empty = np.zeros(len(SIZES))
    scores = [m["scores"][near].max(axis=0) if m else empty for _, _, m in found]
    path = smoothest_sizes(scores)
    sizes = [SIZES[i] if m and row[i] > 1.0 else None for (_, _, m), i, row in zip(found, path, scores)]
    sure = [float(min(1, row[i] / 8)) for i, row in zip(path, scores)]
    return make_rows(found, sizes, sure, center)


def steady_sizes(found):
    """Replace each size with the middle one of the 7 frames around it (half a second).

    If most of those 7 have no reading, such as in the middle of a blink or a look
    to the side, drop it: a lone reading is more likely a mistake than an eye.
    """
    raw = np.array([m["size"] if m else np.nan for _, _, m in found])
    sizes, sure = [], []
    for i, value in enumerate(raw):
        around = raw[max(0, i - 3):i + 4]
        around = around[np.isfinite(around)]
        sizes.append(float(np.median(around)) if np.isfinite(value) and len(around) >= 4 else None)
        # Neighbors that disagree mean the reading is shaky.
        sure.append(float(np.clip(1 - 10 * np.std(around), 0, 1)) if len(around) else 0.0)
    return sizes, sure


def make_rows(found, sizes, sure, center=None):
    """The table that goes into the csv file, and the check pictures."""
    rows, pictures = [], []
    for (n, t, m), size, conf in zip(found, sizes, sure):
        out = {"frame": n, "t_sec": t, "cx": None, "cy": None, "iris_r": None,
               "pupil_r": None, "ratio": None, "conf": 0.0}
        if m and size:
            x, y, r = m["eye"]
            out.update(cx=x, cy=y, iris_r=r, pupil_r=size * r, ratio=size, conf=conf)
            if "crop" in m:
                where = m["center"] if center is None else center
                pictures.append(draw(m, where, size, f"{t:.0f}s  {size:.0%}"))
        rows.append(out)
    return rows, pictures


def draw(m, center, size, label):
    """The cut-out eye with and without the circles, for checking by eye."""
    # Brighten the picture, because a dark pupil in a dark iris is hard to see.
    plain = np.clip(m["crop"].astype(np.float32) * 2.2, 0, 255).astype(np.uint8)
    marked = plain.copy()
    x, y, r = m["iris"]
    pupil = (x + center[0] * r, y + center[1] * r)
    cv2.circle(marked, (round(x), round(y)), round(r), (255, 200, 0), 1, cv2.LINE_AA)
    cv2.circle(marked, (round(pupil[0]), round(pupil[1])), round(size * r), (0, 255, 0), 1, cv2.LINE_AA)
    cv2.putText(plain, label, (8, 24), 0, 0.7, (0, 0, 255), 2)
    return np.hstack([plain, marked])
