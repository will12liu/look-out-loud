"""Listen to a video's sound and work out when each YES and NO answer happened.

This is where the training labels come from. Nobody types them in: the phone
records the beeps, and each kind of beep has its own pitch.
"""
import subprocess
import imageio_ffmpeg
import numpy as np
from settings import REST_HZ, NO_HZ, YES_HZ, ANSWER_SECONDS

RATE = 8000    # sound samples per second
WINDOW = 800   # 0.1 seconds of sound at a time
HOP = 160      # move forward 0.02 seconds each step


def load_sound(video_path):
    """The video's sound as a list of numbers between -1 and 1."""
    command = [imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", str(video_path),
               "-map", "0:a:0", "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"]
    result = subprocess.run(command, capture_output=True)
    if result.returncode != 0:
        raise SystemExit(f"Could not read the sound in {video_path}.\n{result.stderr.decode()}")
    return np.frombuffer(result.stdout, dtype=np.int16) / 32768


def find_tone(sound, hz):
    """Start times of every beep at one pitch.

    A beep is a moment when most of the sound's energy sits at that pitch.
    """
    count = max(0, (len(sound) - WINDOW) // HOP)
    if count == 0:
        return []
    pieces = np.lib.stride_tricks.sliding_window_view(sound, WINDOW)[::HOP][:count]
    pieces = pieces * np.hanning(WINDOW)
    power = np.abs(np.fft.rfft(pieces, axis=1)) ** 2      # one column per 10 Hz
    k = round(hz / 10)
    at_pitch = power[:, k - 2:k + 3].sum(axis=1)
    total = power[:, 20:].sum(axis=1) + 1e-9              # ignore rumble below 200 Hz
    on = (at_pitch / total > 0.5) & (at_pitch > 1e-3)
    # Group neighboring "on" moments, and keep groups about as long as a beep.
    edges = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
    starts, ends = edges[::2], edges[1::2]
    return [(s * HOP + WINDOW / 2) / RATE for s, e in zip(starts, ends)
            if 0.12 < (e - s) * HOP / RATE < 0.6]


def find_answers(video_path):
    """A list of (time the answer started, "yes" or "no")."""
    sound = load_sound(video_path)
    rests = find_tone(sound, REST_HZ)
    answers = [(t, "no") for t in find_tone(sound, NO_HZ)]
    last = -10
    for t in find_tone(sound, YES_HZ):
        if t - last > 1:                 # the second of the two high beeps is skipped
            answers.append((t, "yes"))
        last = t
    # A real answer always has a low beep before it and another after it.
    good = [(t, a) for t, a in sorted(answers)
            if any(3 < t - r < 9 for r in rests) and any(abs(r - t - ANSWER_SECONDS) < 0.5 for r in rests)]
    dropped = len(answers) - len(good)
    if dropped:
        print(f"  Ignored {dropped} beep(s) without a low beep before and after.")
    return good
