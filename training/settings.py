"""Numbers that every other file shares. Change them here, nowhere else."""

# ---- The beeps (record.html uses the same values, keep both in sync) ----
REST_HZ = 500       # one low beep: look far and relax
NO_HZ = 1150        # one middle beep: answer NO, keep looking far
YES_HZ = 1900       # two high beeps: answer YES, look at the near target
BEEP_SECONDS = 0.30
ANSWER_SECONDS = 5  # how long each answer lasts

# ---- What counts as a clear shrink ----
# A pupil that goes from 45% to 40% of the iris has shrunk by 11% of its size.
# In people just resting, 10% went off by mistake in 2% to 9% of tries, depending on the lab.
# The published case study in README.md (Villalobos 2021) also used a 10% drop.
CLEAR_SHRINK = 0.10

# ---- When a trial is too messy to use ----
MIN_TRACKED = 0.5   # at least half of the frames must have a pupil reading

# ---- When the model may answer ----
# Below this confidence it says "unsure", and the app should ask again.
SURE = 0.75
