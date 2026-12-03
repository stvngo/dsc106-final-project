/* The night, scrubbed. Scroll position is the clock: 9:30 a.m. January 7 to 10:30 a.m. January 8.
   A map of the burning pixels and a linked power strip share that clock, and so does the sky. */
import { HOUR, MIN, clamp, fitProjection, fmtClock, fmtDay, fmtInt, fmtWhen, geomBounds, nightRects, parseTime, part, pixelPath, planarPath, reducedMotion, svgFor, tooltip, width, yTitle } from "../util.js";
import { setRailNote } from "../scroll.js";
import { laBase } from "../basemap.js";

const d3 = window.d3;
const T0 = parseTime("2025-01-07T09:30");
const T1 = parseTime("2025-01-08T10:30");
const FIRES = ["palisades", "eaton"];
const PLACES = [
  ["Malibu", -118.78, 34.026, "below"], ["Pacific Palisades", -118.526, 34.045, "below"], ["Santa Monica", -118.491, 34.014, "below"],
  ["Downtown LA", -118.243, 34.052, "below"], ["Pasadena", -118.144, 34.148, "below"], ["Altadena", -118.131, 34.19, "above"],
];
/* Sky states through the scrub, by clock time. */
const SKY = [
  ["2025-01-07T09:30", "day"], ["2025-01-07T15:10", "day"], ["2025-01-07T16:20", "golden"], ["2025-01-07T17:15", "dusk"],
  ["2025-01-07T18:40", "night"], ["2025-01-08T06:10", "night"], ["2025-01-08T07:20", "ash"], ["2025-01-08T10:30", "ash"],
];
/* Pauses: the clock stops at these moments while the scroll carries on, and the power strip
   explains what is on screen. Each entry is a time and the share of the scroll it takes. */
const HOLDS = [["2025-01-07T23:30", 0.04], ["2025-01-08T10:30", 0.04]].map(([time, w]) => ({ tau: (parseTime(time) - T0) / (T1 - T0), w }));
const MOVING = 1 - HOLDS.reduce((sum, h) => sum + h.w, 0);
HOLDS.reduce((before, h) => { h.p0 = h.tau * MOVING + before; return before + h.w; }, 0);
const USUAL_PEAK = parseTime("2025-01-07T15:30");   // middle of the 3 p.m. hour, the summer peak
const PEAK = parseTime("2025-01-07T23:30");         // middle of the 11 p.m. hour
const DAY = parseTime("2025-01-08T10:30");          // 24 hours after the first report of Palisades

/* Scroll position (0 to 1) of a clock time. A time that is paused on maps to the middle of its pause. */
function pOf(t) {
  const tau = (t - T0) / (T1 - T0);
  let p = tau * MOVING;
  for (const h of HOLDS) {
    if (Math.abs(tau - h.tau) < 1e-9) return h.p0 + h.w / 2;
    if (tau > h.tau) p += h.w;
  }
  return p;
}
/* Clock time at a scroll position. */
function tOf(p) {
  let before = 0;
  for (const h of HOLDS) {
    if (p < h.p0) break;
    if (p <= h.p0 + h.w) return new Date(+T0 + h.tau * (T1 - T0));
    before += h.w;
  }
  return new Date(+T0 + clamp((p - before) / MOVING) * (T1 - T0));
}
/* How strongly pause i shows its notes at scroll position p: 1 inside it, fading over a short run either side. */
function holdShown(i, p) {
  const h = HOLDS[i];
  const d = Math.max(h.p0 - p, p - (h.p0 + h.w), 0);
  return reducedMotion() ? +(d === 0) : clamp(1 - d / 0.012);
}
const LINK_KM = 6;      // as in the static spread figure: a pixel joins once it is this close to the connected area

/* The fire drawn over the satellite's pixels so that it reads as burning ground rather than tiles:
   a charred scar where the ground has burned, a ragged, mottled flame over burning pixels, and a
   bright core in the hottest ones. All of it is held inside the final fire perimeters (with a
   soft margin), because a 2 km pixel is coarser than the burn it saw. Returns per-pixel nodes. */
function fireLayer(svg, defs, proj, px, perim, path) {
  const kmPx = Math.abs(proj([-118 + 1 / (111.32 * Math.cos((34.1 * Math.PI) / 180)), 34.1])[0] - proj([-118, 34.1])[0]);
  const id = (n) => `night-${n}`;

  // Mask: the perimeters, widened by about a kilometre and feathered.
  const mask = defs.append("mask").attr("id", id("burn")).attr("maskUnits", "userSpaceOnUse")
    .attr("x", 0).attr("y", 0).attr("width", "100%").attr("height", "100%");
  defs.append("filter").attr("id", id("feather")).append("feGaussianBlur").attr("stdDeviation", kmPx * 0.35);
  mask.append("g").attr("filter", `url(#${id("feather")})`).selectAll("path").data(perim).join("path").attr("d", path)
    .style("fill", "#fff").style("stroke", "#fff").attr("stroke-width", kmPx * 2).attr("stroke-linejoin", "round");

  // Flame: pixel edges broken up by noise, softened, then mottled so the colour is uneven like a burn.
  const flameF = defs.append("filter").attr("id", id("flame")).attr("x", "-20%").attr("y", "-20%").attr("width", "140%").attr("height", "140%");
  flameF.append("feTurbulence").attr("type", "fractalNoise").attr("baseFrequency", 1 / (kmPx * 1.6)).attr("numOctaves", 3).attr("seed", 7).attr("result", "noise");
  flameF.append("feDisplacementMap").attr("in", "SourceGraphic").attr("in2", "noise").attr("scale", kmPx * 2.4)
    .attr("xChannelSelector", "R").attr("yChannelSelector", "G").attr("result", "warp");
  flameF.append("feGaussianBlur").attr("in", "warp").attr("stdDeviation", kmPx * 0.3).attr("result", "soft");
  flameF.append("feTurbulence").attr("type", "fractalNoise").attr("baseFrequency", 1 / (kmPx * 0.8)).attr("numOctaves", 3).attr("seed", 3).attr("result", "grain");
  flameF.append("feColorMatrix").attr("in", "grain").attr("type", "matrix")
    .attr("values", "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -0.2").attr("result", "mottle");
  flameF.append("feComposite").attr("in", "soft").attr("in2", "mottle").attr("operator", "arithmetic")
    .attr("k1", 0.6).attr("k2", 0.55).attr("k3", 0).attr("k4", 0);

  // Scar: the same broken edge, darker and softer.
  const scarF = defs.append("filter").attr("id", id("scar")).attr("x", "-20%").attr("y", "-20%").attr("width", "140%").attr("height", "140%");
  scarF.append("feTurbulence").attr("type", "fractalNoise").attr("baseFrequency", 1 / (kmPx * 0.7)).attr("numOctaves", 3).attr("seed", 11).attr("result", "noise");
  scarF.append("feDisplacementMap").attr("in", "SourceGraphic").attr("in2", "noise").attr("scale", kmPx * 2.4)
    .attr("xChannelSelector", "R").attr("yChannelSelector", "G").attr("result", "warp");
  scarF.append("feGaussianBlur").attr("in", "warp").attr("stdDeviation", kmPx * 0.3);

  defs.append("filter").attr("id", id("core")).attr("x", "-100%").attr("y", "-100%").attr("width", "300%").attr("height", "300%")
    .append("feGaussianBlur").attr("stdDeviation", kmPx * 0.45);

  const g = svg.append("g").attr("class", "fire").attr("mask", `url(#${id("burn")})`).style("pointer-events", "none");
  const pixels = svg.selectAll(".heat-glow path").data();
  const fires = [...new Set(pixels.map((d) => d.fire))];
  const scar = [], flame = [], core = [];
  // One group per fire keeps each filter's working area to that fire.
  const scarG = Object.fromEntries(fires.map((f) => [f, g.append("g").attr("class", "fire-scar").attr("filter", `url(#${id("scar")})`)]));
  const flameG = Object.fromEntries(fires.map((f) => [f, g.append("g").attr("class", "fire-flame").attr("filter", `url(#${id("flame")})`)]));
  const coreG = g.append("g").attr("class", "fire-core").attr("filter", `url(#${id("core")})`);
  pixels.forEach((d) => {
    scar.push(scarG[d.fire].append("path").attr("d", px(d)).style("fill", "var(--char)").style("opacity", 0).node());
    flame.push(flameG[d.fire].append("path").attr("d", px(d)).style("opacity", 0).node());
    const pts = d.p.map((c) => proj(c));
    const cx = d3.mean(pts, (q) => q[0]);
    const cy = d3.mean(pts, (q) => q[1]);
    const c = coreG.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 0).style("opacity", 0).node();
    c._r = Math.sqrt(Math.abs(d3.polygonArea(pts))) * 0.5;
    core.push(c);
  });
  return { scar, flame, core };
}

/* Great-circle distance in km between two [lon, lat] points. */
function km([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

export function create(root, { data, NAME, context, sky }) {
  const elMap = part(root, "map");
  const elStrip = part(root, "strip");
  const section = root.closest(".scrolly");
  const F48 = data.first48;
  const f48Start = parseTime(F48.start);
  const reported = parseTime(data.fires.find((f) => f.id === "palisades").reported[0]);
  let p = 0;
  let D = null;      // drawing state built by build()

  // Text cards carry a time; the scroll engine places them from data-p.
  // A card whose time is a pause stays on screen for the length of that pause.
  for (const card of section.querySelectorAll(".step[data-time]")) {
    const t = parseTime(card.dataset.time);
    const hold = HOLDS.find((h) => Math.abs((t - T0) / (T1 - T0) - h.tau) < 1e-9);
    card.dataset.p = pOf(t).toFixed(4);
    if (hold) card.dataset.hold = hold.w;
  }

  // Per fire: frames as maps, and the first step at which each pixel burns.
  const G = Object.fromEntries(FIRES.map((f) => {
    const g = data.growth[f];
    const frames = g.frames.map((fr) => new Map(fr));
    const first = new Map();
    frames.forEach((fr, k) => fr.forEach((_, i) => { if (!first.has(i)) first.set(i, k); }));
    return [f, { start: parseTime(g.start), step: g.stepMin * MIN, frames, first }];
  }));
  const pixels = FIRES.flatMap((f) => [...G[f].first.keys()].map((i) => ({ ...data.pixels[i], i, fire: f })));

  /* Reach: for each half-hour step, the distance from the reported origin to the farthest pixel
     connected to it. A pixel counts once it lies within LINK_KM of the area already connected,
     so a separate spot fire inside the final perimeter only counts when the fire links up with it. */
  const reach = Object.fromEntries(FIRES.map((f) => {
    const origin = data.fires.find((d) => d.id === f).origin;
    const g = G[f];
    const centre = (i) => [d3.mean(data.pixels[i].p, (c) => c[0]), d3.mean(data.pixels[i].p, (c) => c[1])];
    const area = [origin];
    const pending = [];
    let best = 0;
    const series = g.frames.map((fr, k) => {
      for (const i of fr.keys()) if (g.first.get(i) === k) pending.push(centre(i));
      for (let joined = true; joined && pending.length;) {
        joined = false;
        for (let j = pending.length - 1; j >= 0; j--) {
          if (area.some((q) => km(q, pending[j]) <= LINK_KM)) {
            best = Math.max(best, km(origin, pending[j]));
            area.push(pending[j]);
            pending.splice(j, 1);
            joined = true;
          }
        }
      }
      return best;
    });
    return [f, { origin, series }];
  }));
  const reachAt = (f, t) => {
    const g = G[f];
    const k = Math.floor((t - g.start) / g.step);
    return k < 0 ? null : reach[f].series[Math.min(k, reach[f].series.length - 1)];
  };
  const maxMW = d3.max(FIRES.flatMap((f) => data.growth[f].frames.flat()), (d) => d[1]);
  const level = d3.scaleSqrt().domain([0, maxMW]).range([0, 1]).clamp(true);

  /* Power of one pixel at time t, interpolated between the two half-hour frames around it. */
  function pixelAt(d, t) {
    const g = G[d.fire];
    const k = (t - g.start) / g.step - 0.5;           // frames are half-hour averages: centre them
    const k0 = Math.floor(k);
    const a = g.frames[Math.max(0, k0)]?.get(d.i) || 0;
    const b = g.frames[Math.max(0, k0 + 1)]?.get(d.i) || 0;
    const started = t >= g.start;
    const mw = started ? a + (b - a) * (k - k0) : 0;
    return { mw, burned: started && g.first.get(d.i) < (t - g.start) / g.step };
  }

  /* Fire power in GW at time t, interpolated on the half-hourly series. */
  /* Share of a fire's whole-life energy released by time t (hourly cumulative, interpolated). */
  function shareAt(f, t) {
    const c = data.daily[f].cum;
    const h = (t - parseTime(data.daily[f].start)) / HOUR;
    if (h <= 0) return null;
    const k = Math.min(Math.floor(h), c.length - 1);
    const a = k === 0 ? 0 : c[k - 1];
    return a + (c[k] - a) * clamp(h - k);
  }

  function gwAt(f, t) {
    const k = (t - f48Start) / (F48.stepMin * MIN) - 0.5;
    const k0 = clamp(Math.floor(k), 0, F48[f].length - 1);
    const k1 = clamp(k0 + 1, 0, F48[f].length - 1);
    return Math.max(0, F48[f][k0] + (F48[f][k1] - F48[f][k0]) * clamp(k - k0));
  }

  function build() {
    const perim = data.perimeters.features.filter((f) => FIRES.includes(f.properties.fire));
    const [[x0, y0], [x1, y1]] = geomBounds([...pixels.map((d) => d.p), ...perim.map((f) => f.geometry.coordinates)]);
    const narrow = window.matchMedia("(max-width: 880px)").matches;
    // Power strip: the same clock on the x axis.
    const SW = width(elStrip);
    const SH = narrow ? 76 : 104;
    const m = { top: 8, right: 10, bottom: 24, left: 44 };
    const iw = SW - m.left - m.right;
    const ih = SH - m.top - m.bottom;
    const ssvg = svgFor(elStrip, SW, SH);
    const g = ssvg.append("g").attr("transform", `translate(${m.left},${m.top})`);
    const x = d3.scaleUtc().domain([T0, T1]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, 28]).range([ih, 0]);
    nightRects(g, F48.nights, x, ih);
    g.append("g").attr("class", "axis y").call(d3.axisLeft(y).tickValues([0, 10, 20]).tickSize(3));
    yTitle(g, narrow ? "GW" : "Power (GW)", m.left, ih, "label small");
    const xa = g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).ticks(d3.utcHour.every(narrow ? 6 : 3)).tickFormat((t) => (t.getUTCHours() === 0 ? fmtDay(t) : fmtClock(t))).tickSizeOuter(0));
    xa.selectAll("text").attr("dy", "0.9em");
    const clipId = "night-played";
    const clip = ssvg.append("defs").append("clipPath").attr("id", clipId).append("rect").attr("y", -4).attr("height", ih + 8);
    const times = d3.range(F48.palisades.length).map((i) => new Date(+f48Start + (i + 0.5) * F48.stepMin * MIN));
    const line = d3.line().x((_, i) => x(times[i])).y((v) => y(v)).defined((_, i) => times[i] >= T0 - 30 * MIN && times[i] <= +T1 + 30 * MIN);
    const dots = {};
    for (const f of FIRES) {
      g.append("path").datum(F48[f]).attr("d", line).style("fill", "none").style("stroke", `var(--${f})`).attr("stroke-width", 1.5).style("opacity", 0.22);
      g.append("path").datum(F48[f]).attr("d", line).style("fill", "none").style("stroke", `var(--${f})`).attr("stroke-width", 2.2).attr("clip-path", `url(#${clipId})`);
      dots[f] = g.append("circle").attr("r", 4.5).style("fill", `var(--${f})`).style("stroke", "var(--surface)").attr("stroke-width", 2);
    }
    // Last pause: everything Palisades radiated in its first 24 hours, as the area under its line.
    const day = g.append("g").attr("class", "strip-note").style("opacity", 0);
    const area = d3.area().x((_, i) => x(times[i])).y0(ih).y1((v) => y(v)).defined((_, i) => times[i] >= reported - 30 * MIN && times[i] <= +DAY + 15 * MIN);
    day.append("path").datum(F48.palisades).attr("d", area).style("fill", "var(--palisades)").style("opacity", 0.3);
    day.append("text").attr("class", "label small halo strong").attr("x", narrow ? iw / 2 : x(USUAL_PEAK)).attr("y", y(25.5)).attr("text-anchor", "middle")
      .text(`${Math.round(shareAt("palisades", DAY))}% of ${narrow ? "Palisades’ lifetime energy" : "all the energy Palisades ever released"}`);
    // First pause: the peak against the hour a fire usually peaks.
    const peak = g.append("g").attr("class", "strip-note").style("opacity", 0);
    const xu = x(USUAL_PEAK);
    const xp = x(PEAK);
    const yb = y(27);
    peak.append("path").attr("class", "annot").attr("d", `M${xu},${ih}V${yb}H${xp}V${y(gwAt("palisades", PEAK)) - 7}`).style("fill", "none");
    peak.append("text").attr("class", "label small halo").attr("x", xu + 5).attr("y", yb + 12).text(narrow ? "usual peak" : "usual peak, 3 p.m.");
    peak.append("text").attr("class", "label small halo").attr("x", (xu + xp) / 2).attr("y", yb - 4).attr("text-anchor", "middle").text("8 hours later");
    peak.append("text").attr("class", "label small halo strong").attr("x", xp + 7).attr("y", y(gwAt("palisades", PEAK)) + 2).text("24 GW");
    const marker = g.append("line").attr("class", "marker").attr("y1", -4).attr("y2", ih);

    const readouts = d3.select(part(root, "readouts"));
    readouts.selectAll("*").remove();
    const out = {};
    for (const f of FIRES) {
      const r = readouts.append("div").attr("class", "readout");
      out[f] = r.append("b");
      const lab = r.append("span");
      lab.append("i").attr("class", "swatch").style("background", `var(--${f})`);
      lab.append("span").text(`${NAME[f]}, GW`);
      out[`${f}-reach`] = r.append("span").attr("class", "reach");
      out[`${f}-share`] = r.append("span").attr("class", "reach").text("0% of its energy");
    }

    // The clock and readouts need their text before the free area is measured.
    // The longest line the clock ever shows, so the panel is measured at its tallest; draw() rewrites it.
    if (!part(root, "clock").textContent) part(root, "clock").textContent = "10:30 a.m.";
    part(root, "clock-sub").textContent = "Jan 7 · 13.0 h after the first report · night";
    for (const f of FIRES) { out[f].text("–"); out[`${f}-reach`].text("not started"); }

    // The map fills the screen. The fires are fitted into the part of it that the clock,
    // the power strip and the text cards leave free.
    const W = Math.max(320, elMap.clientWidth);
    const H = Math.max(320, elMap.clientHeight);
    const stage = root.getBoundingClientRect();
    const hud = part(root, "hud").getBoundingClientRect();
    root.style.setProperty("--hud-h", `${Math.round(hud.height)}px`);
    const dock = part(root, "dock").getBoundingClientRect();
    const card = section.querySelector(".step");
    const free = narrow
      ? [[20, dock.bottom - stage.top + 34], [W - 20, H - 250]]
      : [[card.offsetLeft + card.offsetWidth + 48, hud.bottom - stage.top + 44], [W - 48, dock.top - stage.top - 36]];
    if (free[1][1] - free[0][1] < 120) free[1][1] = free[0][1] + 120;
    const proj = d3.geoMercator().fitExtent(free, { type: "MultiPoint", coordinates: [[x0, y0], [x1, y1], [x0, y1], [x1, y0]] });
    const path = planarPath(proj);
    const svg = svgFor(elMap, W, H).attr("class", "full-bleed");
    const defs = svg.append("defs");
    defs.append("filter").attr("id", "night-blur").attr("x", "-60%").attr("y", "-60%").attr("width", "220%").attr("height", "220%")
      .append("feGaussianBlur").attr("stdDeviation", clamp(proj.scale() / 1400, 5, 22));
    laBase(svg, proj, W, H, data, context);
    svg.append("g").selectAll("path").data(perim).join("path").attr("class", "perimeter faint").attr("d", path);
    const px = pixelPath(proj);
    const glow = svg.append("g").attr("class", "heat-glow").attr("filter", "url(#night-blur)").selectAll("path").data(pixels).join("path").attr("d", px);
    const fire = fireLayer(svg, defs, proj, px, perim, path);
    // The satellite's own pixels: invisible, but they take the hover and outline the pixel under the pointer.
    const pix = svg.append("g").attr("class", "heat").selectAll("path").data(pixels).join("path")
      .attr("class", "pixel").attr("d", px)
      .on("pointermove", (event, d) => {
        const s = pixelAt(d, D.t);
        tooltip.show(event, `${NAME[d.fire]} pixel`, [
          ["First seen", fmtWhen(parseTime(d.first))],
          ["Power now", s.mw > 0 ? `${fmtInt(s.mw)} MW` : "not burning"],
        ]);
      })
      .on("pointerleave", tooltip.hide);
    const places = svg.append("g").selectAll("g").data(PLACES.filter((d) => !narrow || !["Santa Monica", "Pasadena"].includes(d[0]))).join("g").attr("class", "place")
      .attr("transform", (d) => `translate(${proj([d[1], d[2]])})`);
    places.append("circle").attr("r", 2);
    places.append("text").attr("class", "map-label").attr("text-anchor", "middle").attr("y", (d) => (d[3] === "above" ? -7 : 14)).text((d) => d[0]);
    svg.append("text").attr("class", "label small").attr("x", proj([-118.62, 33.9])[0]).attr("y", proj([-118.62, 33.9])[1])
      .attr("text-anchor", "middle").text("Pacific Ocean");
    // Reach rings: a dashed circle around each origin, as far as the connected fire has reached.
    const rings = {};
    for (const f of FIRES) {
      const o = reach[f].origin;
      const [ox, oy] = proj(o);
      const pxPerKm = proj([o[0] + 1 / (111.32 * Math.cos((o[1] * Math.PI) / 180)), o[1]])[0] - ox;
      const ring = svg.append("g").attr("class", "reach").attr("transform", `translate(${ox},${oy})`).style("display", "none");
      rings[f] = { ring, circle: ring.append("circle").attr("class", "reach-ring"), label: ring.append("text").attr("class", "reach-label"), pxPerKm };
      ring.append("circle").attr("class", "reach-origin").attr("r", 4);
    }
    // Fire names sit above each final perimeter.
    for (const f of perim) {
      const [[bx0], [bx1, by1]] = geomBounds([f.geometry.coordinates]);
      const [lx, ly] = proj([(bx0 + bx1) / 2, by1]);
      svg.append("text").attr("class", "fire-label map-label").attr("x", lx).attr("y", ly - 12).attr("text-anchor", "middle").text(`${NAME[f.properties.fire]} Fire`);
    }
    // Scale bar and colour key sit just under the fires.
    const ky = free[1][1] + (narrow ? 30 : 22);
    const kmPx = proj([-118 + 10 / (111.32 * Math.cos((34.1 * Math.PI) / 180)), 34.1])[0] - proj([-118, 34.1])[0];
    const bar = svg.append("g").attr("class", "scalebar").attr("transform", `translate(${free[0][0]},${ky})`);
    bar.append("path").attr("d", `M0,-4V0H${kmPx}V-4`);
    bar.append("text").attr("class", "map-key map-label").attr("x", kmPx + 6).attr("y", 0).text("10 km");
    const key = svg.append("g").attr("transform", `translate(${free[1][0] - 150},${ky})`);
    const grad = svg.select("defs").append("linearGradient").attr("id", "night-heat");
    const keyStops = grad.selectAll("stop").data(d3.range(0, 1.01, 0.1)).join("stop").attr("offset", (t) => `${t * 100}%`);
    key.append("rect").attr("x", 34).attr("y", -8).attr("width", 60).attr("height", 8).attr("rx", 2).style("fill", "url(#night-heat)");
    key.append("text").attr("class", "map-key map-label").attr("x", 28).attr("text-anchor", "end").text("Less");
    key.append("text").attr("class", "map-key map-label").attr("x", 100).text("more MW");

    D = { pix: pix.nodes(), glow: glow.nodes(), fire, keyStops, x, y, clip, marker, dots, out, rings, notes: [peak, day], t: T0, last: null };
    recolor();
    draw();
  }

  function draw() {
    if (!D) return;
    let t = tOf(p);
    if (reducedMotion()) t = new Date(Math.round(t / (30 * MIN)) * 30 * MIN);
    D.t = t;

    D.pix.forEach((node, i) => {
      const d = node.__data__;
      const s = pixelAt(d, t);
      const key = s.mw > 0 ? Math.round(level(s.mw) * 32) : s.burned ? -1 : -2;
      if (node._key === key) return;
      node._key = key;
      node.style.pointerEvents = key > -2 ? "auto" : "none";
      const lvl = key / 32;
      const g = D.glow[i];
      g.style.fill = key >= 0 ? sky.heat(lvl) : "none";
      g.style.opacity = key >= 0 ? 0.35 + 0.65 * lvl : 0;
      // Ground that has burned turns to char; burning ground carries a flame and, when hot, a bright core.
      const { scar, flame, core } = D.fire;
      scar[i].style.opacity = key === -2 ? 0 : key === -1 ? 0.7 : 0.45;
      flame[i].style.fill = key >= 0 ? sky.heat(0.05 + 0.75 * lvl) : "none";
      flame[i].style.opacity = key >= 0 ? 0.6 + 0.35 * Math.sqrt(lvl) : 0;
      const c = core[i];
      c.setAttribute("r", key >= 0 ? (c._r * (0.2 + 0.5 * lvl)).toFixed(1) : 0);
      c.style.fill = sky.heat(1);
      c.style.opacity = key >= 0 ? 0.7 * lvl ** 2 : 0;
    });

    const xt = D.x(t);
    D.marker.attr("x1", xt).attr("x2", xt);
    D.clip.attr("x", -2).attr("width", xt + 2);
    for (const f of FIRES) {
      const v = gwAt(f, t);
      D.dots[f].attr("cx", xt).attr("cy", D.y(v)).style("opacity", v > 0.05 ? 1 : 0);
      D.out[f].text(v > 0.05 ? v.toFixed(1) : "–");
      const r = reachAt(f, t);
      const R = D.rings[f];
      D.out[`${f}-reach`].text(r == null ? "not started" : `reach ${r.toFixed(1)} km`);
      const share = shareAt(f, t);
      D.out[`${f}-share`].text(share == null ? "" : `${Math.round(share)}% of its energy`);
      R.ring.style("display", r == null ? "none" : null);
      if (r != null) {
        const rad = r * R.pxPerKm;
        R.circle.attr("r", rad).style("display", r > 0.5 ? null : "none");
        R.label.attr("x", rad * 0.71 + 4).attr("y", -rad * 0.71 - 4).text(r > 0.5 ? `${r.toFixed(1)} km` : "");
      }
    }

    D.notes.forEach((note, i) => {
      const o = holdShown(i, p);
      if (note._o !== o) { note._o = o; note.style("opacity", o); }
    });

    // The satellite scans every 5 minutes: the clock ticks in those steps.
    const shown = new Date(Math.floor(t / (5 * MIN)) * 5 * MIN);
    const label = `${fmtClock(shown)}`;
    if (label !== D.last) {
      D.last = label;
      part(root, "clock").textContent = label;
      const h = (shown - reported) / HOUR;
      const dark = F48.nights.some(([a, b]) => shown >= parseTime(a) && shown < parseTime(b));
      part(root, "clock-sub").textContent = `${fmtDay(shown)} · ${h < 0 ? "before the first report" : `${h.toFixed(1)} h after the first report`}${dark ? " · night" : ""}`;
    }
    setRailNote(p > 0 && p < 1 ? `${fmtDay(shown)}, ${label}` : null);
  }

  /* The heat ramp differs between dark and light pages: repaint when the page tone changes. */
  function recolor() {
    if (!D) return;
    D.keyStops.attr("stop-color", (t) => sky.heat(t));
    for (const node of D.pix) node._key = null;
  }
  sky.onChange(() => { recolor(); draw(); });

  build();
  return {
    resize: build,
    progress(v) { p = v; draw(); },
    skyStops: () => SKY.map(([time, sky]) => ({ p: pOf(parseTime(time)), sky })),
  };
}
