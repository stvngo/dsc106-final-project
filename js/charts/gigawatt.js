/* 24 gigawatts as 24 reactor cooling towers. Static on purpose: the count is the message. */
import { part } from "../util.js";

const TOWER = "M1,34 C7,24 9.5,13 8,2 H18 C16.5,13 19,24 25,34 Z";

export function create(root, { data }) {
  const el = part(root, "chart");
  const n = Math.round(data.fires.find((f) => f.id === "palisades").peakGW);
  const tower = `<svg viewBox="0 0 26 36" aria-hidden="true"><path d="${TOWER}"/></svg>`;
  const grid = document.createElement("div");
  grid.className = "gw-grid";
  for (let i = 0; i < n; i++) {
    const b = document.createElement("span");
    b.className = "gw-block";
    b.style.transitionDelay = `${i * 40}ms`;
    b.innerHTML = tower;
    grid.append(b);
  }
  const note = document.createElement("p");
  note.className = "gw-note";
  note.innerHTML = `<i>${tower}</i><span>One tower is one gigawatt: about one large nuclear reactor at full output.</span>`;
  el.append(grid, note);
  return {};
}
