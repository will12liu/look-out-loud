// The ways to answer, and everything that differs between them.
//   gaze:  look up for yes, look down for no.
//   blink: one long closing of the eye, when the phone says "Yes?" or "No?".
//   pupil: look near for yes, stay far for no. For someone who can't move their eyes or lids.

const SIGNALS = {
  pupil: {
    rest: 6,                  // seconds of looking far before each answer, same as the training sessions
    seconds: SHAPE.answer_seconds,
    part: "pupil",
    resting: "Looking far",
    yes: "At the tone, look at the dot.",
    no: "At the tone, keep looking at the wall.",
    guide: "Keep your head still and look at the wall. After each high tone, do what I said. Stop at the low tone. Practice takes about 3 minutes. It starts now.",
    start: "Look at the wall. After each high tone, look at the dot for yes, or keep looking at the wall for no. Questions start now.",
    how: "Near dot means yes. Far wall means no. Wait for the high tone.",
    small: "The pupil change was too small to call.",
    hidden: "They blinked or the pupil was hidden for too long.",
    data: "relative pupil change: early, middle, late, smallest",
    each: () => PRACTICE.EACH,
    learn: (rows, labels) => learnEye(rows, labels, predict),
  },
  gaze: {
    rest: 3,
    seconds: GAZE.answer_seconds,
    part: "eye",
    resting: "Looking straight ahead",
    yes: "At the tone, look up.",
    no: "At the tone, look down.",
    guide: "Up means yes. Down means no. Keep your head still and look straight ahead. After each high tone, look where I said, and stay there until the low tone. Then look straight ahead again. Practice starts now.",
    start: "Up means yes. Down means no. Look straight ahead. Answer after each high tone, and stay there until the low tone. Questions start now.",
    how: "Up means yes. Down means no. Wait for the high tone.",
    small: "The eye didn't clearly go up or down, or didn't stay there until the low tone.",
    hidden: "They blinked, their head moved a lot, or something was in the way.",
    data: "how far the eye moved, in iris radiuses, up is positive",
    each: () => GAZE.EACH,
    learn: learnGaze,
    clear: (row, yes) => readGaze(row, { up: GAZE.CLEAR, down: -GAZE.CLEAR_DOWN }).label === (yes ? "yes" : "no"),
    misses: GAZE.MISSES,
  },
  blink: {
    rest: 2,
    seconds: 2 * (BLINK.LISTEN + 0.7),
    part: "eye",
    resting: "Eye open",
    yes: "Answer yes.",
    no: "Answer no.",
    guide: "I'll say yes, and then no. At the one you mean, close your eyes gently for about one second. Then open them. Normal blinks don't count. Practice starts now.",
    start: "After each question I'll say yes, and then no. At the one you mean, close your eyes gently for about one second. Questions start now.",
    how: "The phone says yes, then no. Close the eyes for one second at the right one.",
    small: "I didn't see the eye close for long enough.",
    hidden: "Their eye was already closed, their head moved, or something was in the way.",
    data: "which word they closed their eyes at, and for how many seconds",
    each: () => BLINK.EACH,
    learn: learnBlink,
    clear: (row, yes) => row.read === (yes ? "yes" : "no"),
    misses: BLINK.MISSES,
  },
};

// "Find out for me" tries these, in this order. Near and far needs a dot and a wall, so it comes last, by hand.
const TRY_FIRST = ["gaze", "blink"];
