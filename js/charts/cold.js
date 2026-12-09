/* Cold open: the Los Angeles coast from 11 p.m. to midnight on January 7, with each satellite pixel's
   average fire power over that hour, a label per fire and a colour key. */
import { MIN, fitProjection, parseTime, part, pixelPath } from "../util.js";

import { laBase } from "../basemap.js";

const d3 = window.d3;
const AT = "2025-01-07T23:00";
const FRAMES = 2;                                     // two 30-minute frames: 11 p.m. to midnight
const FIRES = [["palisades", "Palisades"], ["eaton", "Eaton"]];
const fmtPower = (mw) => (mw >= 1000 ? `${d3.format(".2~f")(mw / 1000)} GW` : `${Math.round(mw)} MW`);

export function create(root, { data, context, sky }) {
  const el = part(root, "chart");

  // Hourly average per pixel: a pixel missing from one frame counts as zero there, so the
  // pixels of a fire add up to the fire's hourly average power (the 24 GW in the text).
  const burning = [];
  const totals = {};
  for (const [fire] of FIRES) {
    const G = data.growth[fire];
    const k = Math.round((parseTime(AT) - parseTime(G.start)) / (G.stepMin * MIN));
    const sum = new Map();
    for (let j = k; j < k + FRAMES; j++) for (const [i, mw] of G.frames[j] || []) sum.set(i, (sum.get(i) || 0) + mw);
    for (const [i, mw] of sum) burning.push({ ...data.pixels[i], fire, mw: mw / FRAMES });
    totals[fire] = d3.sum(sum.values()) / FRAMES;
  }
  const maxMw = d3.max(burning, (d) => d.mw);

  function render() {
    const W = Math.max(320, el.clientWidth);
    const H = Math.max(320, el.clientHeight);
    const narrow = W < 640;
    // The fires sit in the lower part of the screen, under the opening lines of text.
    const [lon0, lon1] = W > H ? [-119.3, -117.6] : [-118.82, -117.94];
    const span = (lon1 - lon0) * Math.cos((34.1 * Math.PI) / 180) * (H / W);     // degrees of latitude on screen
    const proj = fitProjection([[lon0, 34.12 - 0.3 * span], [lon1, 34.12 + 0.7 * span]], W, H);
    d3.select(el).selectAll("*").remove();
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMidYMid slice");
    const defs = svg.append("defs");
    defs.append("filter").attr("id", "cold-blur").attr("x", "-50%").attr("y", "-50%").attr("width", "200%").attr("height", "200%")
      .append("feGaussianBlur").attr("stdDeviation", Math.max(5, W / 180));
    laBase(svg, proj, W, H, data, context).style("opacity", 0.7);

    const level = d3.scaleSqrt().domain([0, maxMw]).range([0.15, 1]);
    const px = pixelPath(proj);
    const layer = (cls) => svg.append("g").attr("class", cls).selectAll("path").data(burning).join("path")
      .attr("d", px).style("fill", (d) => sky.heat(level(d.mw)));
    // A soft glow underneath, then the pixels themselves as crisp squares on top.
    layer("cold-glow").attr("filter", "url(#cold-blur)").style("opacity", (d) => 0.2 + 0.5 * level(d.mw));
    layer("cold-core").style("stroke", "rgb(0 0 0 / 0.6)").attr("stroke-width", 1);

    // One label above each fire: its name and its average power this hour.
    const pts = (f) => burning.filter((d) => d.fire === f).flatMap((d) => d.p.map(proj));
    for (const [fire, name] of FIRES) {
      const p = pts(fire);
      if (!p.length) continue;
      const x = Math.min(W - 16, Math.max(16, d3.mean(p, (c) => c[0])));
      const y = d3.min(p, (c) => c[1]) - 12;
      const anchor = x > W - 120 ? "end" : x < 120 ? "start" : "middle";
      const t = svg.append("text").attr("class", "label map-label cold-fire cold-annot").attr("x", x).attr("y", y).attr("text-anchor", anchor);
      t.append("tspan").attr("class", "strong").text(name);
      t.append("tspan").text(` · ${Math.round(totals[fire] / 1000)} GW`);
    }

    // Caption under the lower of the two fires.
    const all = burning.flatMap((d) => d.p.map(proj));
    const low = d3.max(all, (c) => c[1]);
    const mid = d3.mean(all.filter((c) => c[1] > low - H * 0.08), (c) => c[0]);
    // Centred under the fire, but moved in from the edge so the whole line stays on screen.
    const caption = svg.append("text").attr("class", "label small mono map-label").attr("y", low + 26).attr("text-anchor", "middle")
      .text("GOES-18 fire pixels, 11 p.m. to midnight");
    const half = caption.node().getComputedTextLength() / 2;
    caption.attr("x", Math.max(16 + half, Math.min(W - 16 - half, mid)));

    // Colour key: power per pixel on the same square-root scale as the map.
    const kw = narrow ? 150 : 200;
    // Beside the Palisades pixels on wide screens; under the caption on narrow ones.
    const pal = pts("palisades");
    const [kx, ky] = narrow
      ? [Math.max(16, mid - kw / 2), low + 52]
      : [d3.max(pal, (c) => c[0]) + 36, d3.mean(pal, (c) => c[1]) + 4];
    const grad = defs.append("linearGradient").attr("id", "cold-key");
    d3.range(0, 1.001, 0.1).forEach((t) => grad.append("stop").attr("offset", `${t * 100}%`).attr("stop-color", sky.heat(0.15 + 0.85 * t)));
    const key = svg.append("g").attr("class", "cold-key cold-annot").attr("transform", `translate(${kx},${ky})`);
    key.append("text").attr("class", "label small map-label").attr("y", -8).text(narrow ? "Fire power per pixel" : "Fire power per 2.3 × 2.8 km pixel (square-root scale)");
    key.append("rect").attr("width", kw).attr("height", 8).attr("rx", 2).style("fill", "url(#cold-key)");
    const kxs = d3.scaleSqrt().domain([0, maxMw]).range([0, kw]);
    const ticks = [0, 500, maxMw >= 2000 ? 2000 : maxMw].filter((v, i, a) => v <= maxMw && a.indexOf(v) === i);
    key.selectAll("text.tick").data(ticks).join("text").attr("class", "label small mono map-label tick")
      .attr("x", (v) => kxs(v)).attr("y", 22).attr("text-anchor", (v, i) => (i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"))
      .text((v) => (v === 0 ? "0" : fmtPower(v)));
  }

  render();

  // "Read the map": the labels and key stay hidden until asked for, so the opening reads as a
  // scene first. Showing them fades the opening lines; scrolling on puts everything back.
  const header = root.closest(".cold");
  const btn = d3.select(root).append("button").attr("type", "button").attr("class", "chip cold-toggle")
    .attr("aria-pressed", "false").text("Read the map").node();
  let shownAt = null;
  const setShown = (on) => {
    header.classList.toggle("show-data", on);
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = on ? "Back to the story" : "Read the map";
    shownAt = on ? window.scrollY : null;
  };
  btn.addEventListener("click", () => setShown(shownAt == null));
  window.addEventListener("scroll", () => {
    if (shownAt != null && Math.abs(window.scrollY - shownAt) > window.innerHeight * 0.35) setShown(false);
  }, { passive: true });

  // The map recedes as the title scrolls up over it.
  const title = document.querySelector(".title-block");
  const fade = () => {
    const top = title.getBoundingClientRect().top / window.innerHeight;
    root.style.opacity = Math.max(0.28, Math.min(1, top * 1.4 - 0.1));
  };
  window.addEventListener("scroll", fade, { passive: true });
  fade();
  return { resize: render };
}
