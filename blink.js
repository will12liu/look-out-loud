// Reads an answer from one long, deliberate closing of the eye.
//
// The phone says "Yes?" and waits, then says "No?" and waits. Closing the eye
// during one of the two waits picks it. So a missed blink becomes no answer
// at all, not the opposite answer. Closing much too late can still pick the wrong word.
// It uses the pictures and the numbers from GazeTracker in gaze.js. An eye is
// closed when the darkest round spot in its place got much brighter, because
// lids are brighter than an iris, or when the eye model sees no iris there.

const BLINK = {
  LISTEN: 2.5,      // how long to wait after "Yes?" and after "No?"
  EARLY: 0.2,       // a closing may start this long before the phone finishes the word
  LONG: 0.6,        // a closing must last this long. Normal blinks take 0.1 to 0.4 seconds
  TOO_LONG: 3,      // longer than this looks like sleep
  PALER: 1.2,       // closed: the spot is this many times brighter than the resting iris
  DOUBT: 0.6,       // and this much more if the eye model still sees a whole iris there, like when they look down
  SAME_FACE: 0.7,  // skin match. Below this, the head turned or a hand is in the way
  SURE: 0.6,        // share of the pictures in a closing that must clearly be closed
  GAP: 0.1,         // skip over unclear or open pictures in the middle of a closing, up to this many seconds
  min_tracked: 0.6, // share of pictures where the face was in view
  EACH: 3,          // practice: this many yes and this many no
  MISSES: 1,        // practice answers that may be unclear. None may be backwards
};

// How dark the iris is while the eye rests, or null if it wasn't open and clear.
function restingShade(found, from, to) {
  const list = found.filter(f => f.t >= from && f.t < to), open = list.filter(f => f.up !== null);
  return open.length >= 5 && open.length >= 0.6 * list.length ? middleOf(open.map(f => f.shade)) : null;
}

// One of true (closed), false (open) or null (can't tell) for a picture.
function isShut(f, rest) {
  if (f.skin < BLINK.SAME_FACE) return null;
  return f.share !== null && f.share < IRIS_SHARE || f.shade > (BLINK.PALER + BLINK.DOUBT * Math.min(1, f.share ?? 1)) * rest;
}

// Every time the eye was closed: a list of {from, last, to, sure}. last is the last picture
// that was clearly closed, so missing pictures can't make a blink look long.
// to is null if it never opened again. sure is the share of pictures that were clearly closed.
function closings(found, rest) {
  const seen = found.map(f => ({ t: f.t, shut: isShut(f, rest) })), list = [];
  let now = null;
  for (const { t, shut } of seen) {
    if (shut && !now) now = { from: t, sure: 0, all: 0 };
    if (!now) continue;
    now.all++;
    if (shut) { now.last = t; now.sure++; now.open = null; }
    else {
      if (now.open === null && shut === false) now.open = t;
      if (t - now.last > BLINK.GAP && now.open !== null) { list.push({ from: now.from, last: now.last, to: now.open, sure: now.sure / now.all }); now = null; }
    }
  }
  if (now) list.push({ from: now.from, last: now.last, to: null, sure: now.sure / now.all });
  return list;
}

// What happened after one of the two words, for closings that start between from and to.
//   "closed": one long closing that began in time, and the eye opened again
//   "closing": the eye is closed right now
//   "asleep": closed for too long, or already closed when the word came
//   "hidden": the face was out of view for too long
//   "none": nothing yet
function blinkAt(found, rest, from, to) {
  const last = found.length ? found[found.length - 1].t : from;
  for (const c of closings(found.filter(f => f.t > from - 1.5), rest)) {
    const long = (c.to ?? last) - c.from;
    if (c.sure < BLINK.SURE || c.from > to || (c.to !== null && c.to < from)) continue;
    if (long > BLINK.TOO_LONG || (c.from < from && long >= BLINK.LONG)) return "asleep";
    if (c.to === null) return "closing";
    if (c.last - c.from >= BLINK.LONG) return "closed";
  }
  const during = found.filter(f => f.t >= from && f.t <= to);
  // Hidden pictures, and none at all, both mean nobody knows.
  if (during.length < 5 * (Math.min(to, last) - from) || during.filter(f => isShut(f, rest) !== null).length < BLINK.min_tracked * during.length) return "hidden";
  return "none";
}

// rows is a list of {read}, labels a list of 1 (yes) or 0 (no).
// There is nothing to learn about the person here, only whether it works for them.
function learnBlink(rows, labels) {
  const wanted = labels.map(l => l ? "yes" : "no");
  const right = rows.filter((r, i) => r.read === wanted[i]).length;
  const backwards = rows.filter((r, i) => r.read !== "unsure" && r.read !== wanted[i]).length;
  return { works: !backwards && right >= rows.length - BLINK.MISSES, more: false, right, of: rows.length, backwards, model: {} };
}

if (typeof module !== "undefined") module.exports = { BLINK, restingShade, isShut, closings, blinkAt, learnBlink };
