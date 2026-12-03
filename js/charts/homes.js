/* Every building destroyed in the Palisades and Eaton fires, one square each, then one mark
   per life lost. A unit chart on canvas: count is the encoding, scrolling only reveals it.

   The squares fill row by row up to a fixed line on the screen (LINE), so the burning front stays
   in place while the filled squares scroll up past it. A pinned panel beside the chart shows the
   running count and crossfades between photographs of each fire as the front moves through it. */
import { fmtInt, part, reducedMotion } from "../util.js";

const LINE = 0.62;           // where the fire front sits, as a share of the screen height
const FRONT_ROWS = 7;        // how many rows behind the front are still drawn burning

export function create(root, { facts, sky }) {
  const el = part(root, "chart");
  const section = root.closest(".homes");
  const panel = section?.querySelector(".homes-panel");
  const panes = panel ? [...panel.querySelectorAll("[data-show-on]")] : [];
  const countEl = panel?.querySelector('[data-part="count"]');
  const labelEl = panel?.querySelector('[data-part="count-label"]');
  const groups = [
    { id: "palisades", name: "Palisades Fire", n: facts.palisades.destroyed, deaths: facts.palisades.deaths },
    { id: "eaton", name: "Eaton Fire", n: facts.eaton.destroyed, deaths: facts.eaton.deaths },
  ];
  const total = groups.reduce((s, g) => s + g.n, 0);
  const lives = groups.reduce((s, g) => s + g.deaths, 0);
  part(root, "source").textContent = `Buildings destroyed and deaths: ${facts.palisades.source}; ${facts.eaton.source}. Damaged buildings are not shown.`;

  const canvas = document.createElement("canvas");
  el.append(canvas);
  const ctx = canvas.getContext("2d");
  let L = null;          // layout
  let shown = "";
  let pane = "";

  function layout() {
    const W = Math.max(280, el.clientWidth);
    const cell = W > 900 ? 8 : W > 560 ? 6 : 5;
    const cols = Math.floor(W / cell);
    const headH = 34;
    const gapH = 28;
    let y = 0;
    const blocks = groups.map((g) => {
      const rows = Math.ceil(g.n / cols);
      const b = { ...g, y: y + headH, rows };
      y += headH + rows * cell + gapH;
      return b;
    });
    const r = W > 560 ? 6 : 5;
    const pitch = r * 2 + 14;
    const perRow = Math.max(8, Math.floor((W + 14) / pitch));
    const lifeRows = Math.ceil(lives / perRow);
    const livesY = y + 70;
    const H = livesY + lifeRows * pitch + 8;
    L = { W, H, cell, cols, blocks, r, pitch, perRow, livesY };
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    shown = "";
    update();
  }

  /* How far the front has reached: per block, the squares above the line, filled left to right
     along the row the line is crossing. */
  function state() {
    if (reducedMotion()) return { filled: groups.map((g) => g.n), lifeCount: lives, y: Infinity };
    const y = window.innerHeight * LINE - canvas.getBoundingClientRect().top;
    const filled = L.blocks.map((b) => Math.max(0, Math.min(b.n, Math.round(((y - b.y) / L.cell) * L.cols))));
    const lifeCount = Math.max(0, Math.min(lives, Math.floor((y - L.livesY + 60) / 6)));
    return { filled, lifeCount, y };
  }

  function update() {
    if (!L) return;
    const { filled, lifeCount, y } = state();
    const key = `${filled.join(",")}|${lifeCount}`;
    if (key !== shown) { shown = key; draw(filled, lifeCount); }
    syncPanel(filled, y);
  }

  function draw(filled, lifeCount) {
    const ink = sky.color("ink") || "#111";
    const ink2 = sky.color("ink-2") || "#555";
    const ember = sky.color("ember") || "#d9480f";
    const count = filled.reduce((s, v) => s + v, 0);
    const front = L.cols * FRONT_ROWS;
    ctx.clearRect(0, 0, L.W, L.H);
    ctx.textBaseline = "alphabetic";
    let before = 0;                                       // squares counted in earlier blocks
    L.blocks.forEach((b, k) => {
      const n = filled[k];
      ctx.fillStyle = ink;
      ctx.font = '600 15px "IBM Plex Sans", system-ui, sans-serif';
      ctx.fillText(b.name, 0, b.y - 12);
      const w = ctx.measureText(b.name).width;
      ctx.fillStyle = ink2;
      ctx.font = '13px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(`${fmtInt(n)} of ${fmtInt(b.n)} buildings`, w + 12, b.y - 12);
      // The newest squares are drawn hot and darken as the front moves on.
      const s = L.cell - (L.cell > 6 ? 2 : 1.5);
      for (let i = 0; i < n; i++) {
        const age = (count - (before + i)) / front;
        if (age >= 1 || count >= total) { ctx.fillStyle = ink; ctx.globalAlpha = 0.8; }
        else { ctx.fillStyle = sky.heat(0.25 + 0.6 * (1 - age)); ctx.globalAlpha = 1; }
        ctx.fillRect((i % L.cols) * L.cell, b.y + Math.floor(i / L.cols) * L.cell, s, s);
      }
      ctx.globalAlpha = 1;
      before += n;
    });
    if (lifeCount > 0) {
      ctx.fillStyle = ink;
      ctx.font = '400 26px "Newsreader", Georgia, serif';
      ctx.fillText(`${lives} lives were lost.`, 0, L.livesY - 30);
      ctx.fillStyle = ember;
      for (let i = 0; i < lifeCount; i++) {
        ctx.beginPath();
        ctx.arc(L.r + (i % L.perRow) * L.pitch, L.livesY + L.r + Math.floor(i / L.perRow) * L.pitch, L.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /* The panel: the running count for the fire the front is in, and that fire's photograph
     (the first one for the first half of its squares, the second one after). Once the front
     reaches the row of lives lost, the panel shows the death toll and the memorial photograph. */
  function syncPanel(filled, y) {
    if (!panel) return;
    const [pal, eat] = L.blocks;
    let next;
    if (y >= L.livesY - 60) {
      next = "memorial";
      if (countEl) countEl.textContent = fmtInt(lives);
      if (labelEl) labelEl.textContent = "people died in the Palisades and Eaton fires";
    } else {
      const inEaton = y >= eat.y - L.cell;
      const b = inEaton ? eat : pal;
      const k = inEaton ? 1 : 0;
      next = `${b.id}-${filled[k] >= b.n / 2 ? 2 : 1}`;
      if (countEl) countEl.textContent = fmtInt(filled[k]);
      if (labelEl) labelEl.textContent = `of ${fmtInt(b.n)} buildings destroyed in the ${b.name}`;
    }
    if (next === pane) return;
    pane = next;
    for (const p of panes) {
      const on = p.dataset.showOn === next;
      p.classList.toggle("is-shown", on);
      p.setAttribute("aria-hidden", String(!on));
    }
  }

  sky.onChange(() => { shown = ""; update(); });
  document.fonts?.ready.then(() => { shown = ""; update(); });
  layout();
  return {
    resize: layout,
    progress() { update(); },
  };
}
