// Draws the parts of the big eye that would be boring to write by hand:
// the fibers in the iris and the lashes. The rest of the eye is in index.html.

const IRIS = 205;       // the iris is this big in the drawing

(() => {
  let seed = 3;         // the same "random" numbers every time, so the eye never changes
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  // Wavy lines from the pupil outwards. The pupil is drawn on top and hides where they start.
  function fibers(count, from, to) {
    let path = "";
    for (let i = 0; i < count; i++) {
      const angle = (i + random()) / count * 2 * Math.PI, end = to - 40 * random();
      const at = (r, turn) => `${(r * Math.cos(angle + turn)).toFixed(1)} ${(r * Math.sin(angle + turn)).toFixed(1)}`;
      path += `M${at(from, 0)}Q${at((from + end) / 2, 0.12 * (random() - 0.5))} ${at(end, 0.04 * (random() - 0.5))}`;
    }
    return path;
  }
  $("fibers-dark").setAttribute("d", fibers(120, 60, IRIS - 8));
  $("fibers-light").setAttribute("d", fibers(150, 60, IRIS - 14));
  $("fibers-inner").setAttribute("d", fibers(90, 60, 158));

  // Lashes: thin curved triangles along a lid. A lid is a curve with four points.
  function lashes(lid, count, length) {
    let path = "";
    for (let i = 0; i < count; i++) {
      const t = (i + 0.3 + 0.5 * random()) / count, s = 1 - t;
      const on = k => s * s * s * lid[0][k] + 3 * s * s * t * lid[1][k] + 3 * s * t * t * lid[2][k] + t * t * t * lid[3][k];
      const x = on(0), y = on(1), long = length * (0.7 + 0.4 * random()) * (0.55 + 0.45 * Math.sin(Math.PI * t));
      const lean = (x - 470) / 480;      // lashes fan out from the middle
      const tipX = x + lean * Math.abs(long) * 1.1, tipY = y - long;
      const wide = 1.5 + Math.abs(long) * 0.055, bend = x + lean * long * 0.15;
      path += `M${x - wide} ${y}Q${bend} ${y - long * 0.55} ${tipX} ${tipY}Q${bend + wide} ${y - long * 0.4} ${x + wide} ${y}Z`;
    }
    return path;
  }
  $("lashes").setAttribute("d",
    lashes([[110, 262], [250, 110], [380, 70], [520, 72]], 21, 84) + lashes([[520, 72], [690, 76], [840, 150], [926, 268]], 23, 96) +
    lashes([[880, 330], [760, 440], [640, 466], [500, 464]], 17, -30) + lashes([[500, 464], [380, 462], [280, 440], [190, 390]], 12, -24));
})();
