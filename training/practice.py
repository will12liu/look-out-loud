"""Make a FAKE session, to check that everything works before you record.

    python practice.py

It draws a cartoon eye, adds real beeps, and runs extract.py and train.py on it
inside the practice/ folder. The result says nothing about real eyes, and it is
kept apart from your recordings so the two can never mix.
"""
import shutil
import subprocess
import wave
from pathlib import Path
import cv2
import imageio_ffmpeg
import numpy as np
import extract
import train
from settings import REST_HZ, NO_HZ, YES_HZ, BEEP_SECONDS, ANSWER_SECONDS

HERE = Path(__file__).parent
FPS, REST = 15, 6
WIDTH, HEIGHT = 540, 960


def draw_eye(size, open_amount, dx, dy, grain):
    img = np.full((HEIGHT, WIDTH, 3), (120, 155, 195), np.uint8)              # skin (blue, green, red)
    x, y, iris = 270 + dx, 420 + dy, 62
    white = np.zeros((HEIGHT, WIDTH), np.uint8)
    cv2.ellipse(white, (270, 420), (150, max(1, int(56 * open_amount))), 0, 0, 360, 255, -1)
    eye = np.full_like(img, (205, 212, 220))
    cv2.circle(eye, (x, y), iris, (38, 48, 72), -1, cv2.LINE_AA)              # dark brown iris
    cv2.circle(eye, (x, y), round(iris * size), (28, 30, 38), -1, cv2.LINE_AA)
    cv2.rectangle(eye, (x + 8, y + 10), (x + 24, y + 22), (240, 240, 240), -1)  # a reflection
    img[white > 0] = eye[white > 0]
    img = cv2.GaussianBlur(img, (5, 5), 0)
    return cv2.add(img, grain, dtype=cv2.CV_8U)


def make_video(path, seed, shrink=0.18, trials=16):
    """shrink is how much a YES shrinks the pupil. 0 pretends there is no control."""
    rng = np.random.default_rng(seed)
    answers = rng.permutation(["yes", "no"] * (trials // 2))
    seconds = 5 + trials * (REST + ANSWER_SECONDS) + 3
    sound = rng.normal(0, 0.004, int(seconds * 44100))

    def beep(hz, at):
        t = np.arange(int(BEEP_SECONDS * 44100)) / 44100
        start = int(at * 44100)
        sound[start:start + len(t)] += 0.3 * np.sin(2 * np.pi * hz * t)

    target = np.full(int(seconds * FPS), 0.46)
    for i, answer in enumerate(answers):
        rest = 5 + i * (REST + ANSWER_SECONDS)
        beep(REST_HZ, rest)
        beep(NO_HZ if answer == "no" else YES_HZ, rest + REST)
        if answer == "yes":
            beep(YES_HZ, rest + REST + BEEP_SECONDS + 0.12)
            a, b = [int((rest + REST + d) * FPS) for d in (0.5, ANSWER_SECONDS + 0.3)]
            target[a:b] *= 1 - shrink * rng.uniform(0.5, 1.3)
    beep(REST_HZ, 5 + trials * (REST + ANSWER_SECONDS))

    sound_file = path.with_suffix(".wav")
    with wave.open(str(sound_file), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(44100)
        w.writeframes((np.clip(sound, -1, 1) * 32767).astype(np.int16).tobytes())
    ffmpeg = subprocess.Popen(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
         "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-", "-i", str(sound_file),
         "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-pix_fmt", "yuv420p", "-c:a", "aac", str(path)],
        stdin=subprocess.PIPE)
    grains = [rng.normal(0, 3, (HEIGHT, WIDTH, 3)).astype(np.int16) for _ in range(8)]  # camera noise
    size, drift, blink = 0.46, 0.0, 0
    for goal in target:
        size += (goal - size) * 0.12                 # pupils move smoothly, not instantly
        drift = 0.97 * drift + rng.normal(0, 0.004)  # and they wander on their own
        if blink == 0 and rng.random() < 0.012:
            blink = 4
        open_amount = 0.1 if blink else 1.0
        blink = max(0, blink - 1)
        frame = draw_eye(size + drift, open_amount, *rng.integers(-2, 3, 2), grains[rng.integers(8)])
        ffmpeg.stdin.write(frame.tobytes())
    ffmpeg.stdin.close()
    if ffmpeg.wait() != 0:
        raise SystemExit("ffmpeg could not make the practice video.")
    sound_file.unlink()
    return list(answers)


def main():
    folder = HERE / "practice"
    shutil.rmtree(folder, ignore_errors=True)
    (folder / "recordings").mkdir(parents=True)
    print("FAKE DATA: this only checks that the code runs.")
    for i in (1, 2):
        make_video(folder / "recordings" / f"fake{i}.mp4", seed=i)
    extract.main(folder)
    print()
    train.main(folder)
    print("\nFAKE DATA: none of these numbers are about a real eye.")


if __name__ == "__main__":
    main()
