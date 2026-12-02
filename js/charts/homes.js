/* Every building destroyed in the Palisades and Eaton fires, one square each, then one mark
   per life lost. A unit chart on canvas: count is the encoding, scrolling only reveals it. */
import { fmtInt, part, phase, reducedMotion } from "../util.js";

export function create(root, { facts, sky }) {
  const el = part(root, "chart");
  const groups = [
    { name: "Palisades Fire", n: facts.palisades.destroyed, deaths: facts.palisades.deaths },
    { name: "Eaton Fire", n: facts.eaton.destroyed, deaths: facts.eaton.deaths },
  ];
  const total = groups.reduce((s, g) => s + g.n, 0);
  const lives = groups.reduce((s, g) => s + g.deaths, 0);
  part(root, "source").textContent = `Buildings destroyed and deaths: ${facts.palisades.source}; ${facts.eaton.source}. Damaged buildings are not shown.`;

  const canvas = document.createElement("canvas");
  el.append(canvas);
  const ctx = canvas.getContext("2d");
  let L = null;          // layout
  let shown = -1;
  let progress = 0;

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
    shown = -1;
    draw();
  }

  function draw() {
    if (!L) return;
    const k = reducedMotion() ? 1 : phase(progress, 0.12, 0.5);
    const count = Math.round(total * k);
    const front = total * 0.035;
    const showLives = reducedMotion() || progress > 0.52;
    const key = count * 2 + (showLives ? 1 : 0);
    if (key === shown) return;
    shown = key;
    const ink = sky.color("ink") || "#111";
    const ink2 = sky.color("ink-2") || "#555";
    const ember = sky.color("ember") || "#d9480f";
    ctx.clearRect(0, 0, L.W, L.H);
    ctx.textBaseline = "alphabetic";
    let left = count;
    for (const b of L.blocks) {
      const n = Math.max(0, Math.min(b.n, left));
      left -= n;
      ctx.fillStyle = ink;
      ctx.font = '600 15px "IBM Plex Sans", system-ui, sans-serif';
      ctx.fillText(b.name, 0, b.y - 12);
      const w = ctx.measureText(b.name).width;
      ctx.fillStyle = ink2;
      ctx.font = '13px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(`${fmtInt(n)} of ${fmtInt(b.n)} buildings`, w + 12, b.y - 12);
      // The newest squares are drawn hot and darken as the count moves on, like a fire front.
      const s = L.cell - (L.cell > 6 ? 2 : 1.5);
      const done = count - left - n;                      // squares counted before this block
      for (let i = 0; i < n; i++) {
        const age = (count - (done + i)) / front;
        if (age >= 1 || count >= total) { ctx.fillStyle = ink; ctx.globalAlpha = 0.8; }
        else { ctx.fillStyle = sky.heat(0.25 + 0.6 * (1 - age)); ctx.globalAlpha = 1; }
        ctx.fillRect((i % L.cols) * L.cell, b.y + Math.floor(i / L.cols) * L.cell, s, s);
      }
      ctx.globalAlpha = 1;
    }
    if (showLives) {
      ctx.fillStyle = ink;
      ctx.font = '400 26px "Newsreader", Georgia, serif';
      ctx.fillText(`${lives} people died.`, 0, L.livesY - 30);
      ctx.fillStyle = ember;
      for (let i = 0; i < lives; i++) {
        ctx.beginPath();
        ctx.arc(L.r + (i % L.perRow) * L.pitch, L.livesY + L.r + Math.floor(i / L.perRow) * L.pitch, L.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  sky.onChange(() => { shown = -1; draw(); });
  document.fonts?.ready.then(() => { shown = -1; draw(); });
  layout();
  return {
    resize: layout,
    progress(p) { progress = p; draw(); },
  };
}
