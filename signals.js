// The two ways to answer, and every word that differs between them.
//   pupil: look near for yes, stay far for no. For someone who can't move their eyes.
//   gaze:  look up for yes, look down for no. Faster, for someone who can.

const SIGNALS = {
  pupil: {
    rest: 6,                  // seconds of looking far before each answer, same as the training sessions
    seconds: SHAPE.answer_seconds,
    resting: "Looking far",
    yes: "At the tone, look at the dot.",
    no: "At the tone, keep looking at the wall.",
    wall: "look at the wall",
    small: "The pupil change was too small to call.",
    hidden: "They blinked or the pupil was hidden for too long.",
    data: "relative pupil change: early, middle, late, smallest",
  },
  gaze: {
    rest: 3,
    seconds: GAZE.answer_seconds,
    resting: "Looking straight ahead",
    yes: "At the tone, look up.",
    no: "At the tone, look down.",
    wall: "look straight ahead",
    small: "The eye didn't clearly go up or down, or didn't stay there until the low tone.",
    hidden: "They blinked, their head moved a lot, or something was in the way.",
    data: "how far the eye moved, in iris radiuses, up is positive",
  },
};
