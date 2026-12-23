// Draws every sentence as one row. A likely sentence gets a tall row, an
// unlikely one is crossed out and squeezed to a line, but no row is ever removed.
//
//   box      any element with a height
//   list     [{ say, chance }, ...], always in the same order
//   thought  optional: the sentence to point at with a small arrow
//
// Gives back how many sentences are still likely.

const STILL_LIKELY = 1 / 8;     // crossed out when it is 8 times less likely than the best one

function drawNarrowing(box, list, thought = "") {
  if (box.querySelectorAll(".row").length !== list.length) {
    box.innerHTML = `<p class="count"><b></b> <span></span></p><div class="rows" role="img">${list.map(() => `<div class="row"><span></span></div>`).join("")}</div><p>Each answer makes some sentences less likely. None is ever ruled out, so a misread answer can be undone.</p><p class="note"></p>`;
  }
  const area = box.querySelector(".rows"), rows = area.children;
  const best = list.reduce((a, b) => b.chance > a.chance ? b : a);
  const isLeft = s => s.chance >= best.chance * STILL_LIKELY;
  const left = list.filter(isLeft).length;

  // How much room each row gets. The power (0.7) keeps small chances readable
  // at the start, and the 0.006 keeps a crossed-out row from vanishing.
  const room = list.map(s => 0.006 + s.chance ** 0.7 * (isLeft(s) ? 1 : 0.4));
  const all = room.reduce((a, b) => a + b);
  let cameBack = false;

  list.forEach((s, i) => {
    const row = rows[i], text = row.firstChild, height = room[i] / all * area.clientHeight;
    const back = isLeft(s) && row.classList.contains("out");
    cameBack = cameBack || back;
    row.className = `row${isLeft(s) ? "" : " out"}${back ? " back" : ""}${s.say === thought ? " thought" : ""}`;
    row.style.flexGrow = room[i];
    text.textContent = s.say;
    // The biggest letters that fit on 1 to 5 lines. A letter is about half as wide as it is tall.
    const wide = (area.clientWidth - 32) / 0.56, longestWord = Math.max(...s.say.split(" ").map(word => word.length));
    const sizes = [1, 2, 3, 4, 5].map(lines => Math.min(height / lines / 1.3, wide * lines / (s.say.length + 6 * (lines - 1)), wide / longestWord));
    text.style.fontSize = `${Math.min(isLeft(s) ? 40 : 12, Math.max(...sizes))}px`;
  });

  box.querySelector(".count b").textContent = left;
  box.querySelector(".count span").textContent = left === 1 ? "sentence left" : left === list.length ? "sentences it could be" : `of ${list.length} still likely`;
  box.querySelector(".note").textContent = cameBack ? "Blue: crossed out before, now back." : thought ? "Arrow: your thought. The phone doesn't know it." : "";
  area.setAttribute("aria-label", `${left} of ${list.length} sentences still likely. Most likely: ${best.say}`);
  return left;
}
