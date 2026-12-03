/* Replay of one fire in half-hour steps, with a power strip that doubles as a scrubber. */
import { MIN, fireColor, fitProjection, fmtDay, fmtInt, fmtWhen, geomBounds, legend, nightRects, parseTime, part, pixelPath, planarPath, reducedMotion, segmented, svgFor, tooltip, width } from "../util.js";

import { laBase } from "../basemap.js";

const d3 = window.d3;

export function create(root, { data, NAME, context }) {
  const elMap = part(root, "map");
  const elStrip = part(root, "strip");
  const slider = part(root, "slider");
  const playBtn = part(root, "play");
  const state = { fire: "palisades", step: 0, timer: null, update: null };

  function frames() {
    const G = data.growth[state.fire];
    if (!G.firstStep) {
      // First step at which each pixel burns, for the "burned earlier" state.
      G.firstStep = new Map();
      G.frames.forEach((fr, k) => fr.forEach(([p]) => { if (!G.firstStep.has(p)) G.firstStep.set(p, k); }));
    }
    return G;
  }

  function render() {
    const G = frames();
    slider.max = G.frames.length - 1;
    state.step = Math.min(state.step, G.frames.length - 1);

    const pixels = [...G.firstStep.keys()].map((i) => ({ ...data.pixels[i], i }));
    const perim = data.perimeters.features.filter((f) => f.properties.fire === state.fire);
    const [[x0, y0], [x1, y1]] = geomBounds([...pixels.map((p) => p.p), ...perim.map((f) => f.geometry.coordinates)]);
    const pad = 0.035;
    const W = width(elMap);
    const H = Math.round(Math.min(440, Math.max(260, W * 0.58)));
    const proj = fitProjection([[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]], W, H, 12);
    const path = planarPath(proj);
    const svg = svgFor(elMap, W, H).attr("class", "map-frame");
    laBase(svg, proj, W, H, data, context);
    const pix = svg.append("g").selectAll("path").data(pixels).join("path").attr("class", "pixel").attr("d", pixelPath(proj))
      .on("pointermove", (event, d) => {
        const now = new Map(G.frames[state.step]).get(d.i);
        tooltip.show(event, `${NAME[state.fire]} pixel`, [
          ["First seen", fmtWhen(parseTime(d.first))],
          ["Power in this half hour", now == null ? "not burning" : `${fmtInt(now)} MW`],
        ]);
      })
      .on("pointerleave", tooltip.hide);
    svg.append("g").selectAll("path").data(perim).join("path").attr("class", "perimeter").attr("d", path);
    const fire = data.fires.find((f) => f.id === state.fire);
    if (fire.origin) {
      const [ox, oy] = proj(fire.origin);
      svg.append("circle").attr("class", "origin").attr("cx", ox).attr("cy", oy).attr("r", 5);
    }
    // 2 km scale bar
    const kmPerDeg = 111.32 * Math.cos(((y0 + y1) / 2) * Math.PI / 180);
    const a = proj([x0, y0]), b = proj([x0 + 2 / kmPerDeg, y0]);
    const bar = svg.append("g").attr("transform", `translate(16,${H - 18})`);
    bar.append("line").attr("x2", b[0] - a[0]).style("stroke", "var(--ink)").attr("stroke-width", 2);
    bar.append("text").attr("class", "label small map-label").attr("x", (b[0] - a[0]) / 2).attr("y", -6).attr("text-anchor", "middle").text("2 km");

    // Power strip under the map: click or drag to jump.
    const SW = width(elStrip);
    const SH = 72;
    const sm = { top: 6, right: 8, bottom: 22, left: 8 };
    const siw = SW - sm.left - sm.right;
    const sih = SH - sm.top - sm.bottom;
    const strip = svgFor(elStrip, SW, SH).append("g").attr("transform", `translate(${sm.left},${sm.top})`);
    const start = parseTime(G.start);
    const end = new Date(+start + G.frames.length * G.stepMin * MIN);
    const sx = d3.scaleUtc().domain([start, end]).range([0, siw]);
    const sy = d3.scaleLinear().domain([0, d3.max(G.gw) || 1]).range([sih, 0]);
    nightRects(strip, G.nights, sx, sih);
    strip.append("path").datum(G.gw).style("fill", fireColor(state.fire)).style("fill-opacity", 0.35)
      .style("stroke", fireColor(state.fire)).attr("stroke-width", 1.2)
      .attr("d", d3.area().defined((v) => v != null).x((_, i) => sx(new Date(+start + (i + 0.5) * G.stepMin * MIN))).y0(sih).y1((v) => sy(v)));
    strip.append("g").attr("class", "axis x").attr("transform", `translate(0,${sih})`)
      .call(d3.axisBottom(sx).ticks(d3.utcDay.every(1)).tickFormat(fmtDay).tickSizeOuter(0));
    const marker = strip.append("line").attr("class", "marker").attr("y1", 0).attr("y2", sih);
    const seek = (event) => {
      const t = sx.invert(Math.max(0, Math.min(siw, d3.pointer(event, strip.node())[0])));
      setStep(Math.min(G.frames.length - 1, Math.floor((t - start) / (G.stepMin * MIN))));
    };
    strip.append("rect").attr("class", "hit").attr("width", siw).attr("height", sih + sm.bottom)
      .on("pointerdown", (event) => { stop(); seek(event); })
      .on("pointermove", (event) => { if (event.buttons) seek(event); });

    const opacity = d3.scaleSqrt().domain([0, d3.max(G.frames.flat(), (d) => d[1]) || 1]).range([0.35, 1]);
    const isNight = (t) => G.nights.some(([p, q]) => t >= parseTime(p) && t < parseTime(q));
    state.update = () => {
      const k = state.step;
      const now = new Map(G.frames[k]);
      pix.style("fill", (d) => (now.has(d.i) ? fireColor(state.fire) : "var(--burned)"))
        .style("opacity", (d) => (now.has(d.i) ? opacity(now.get(d.i)) : G.firstStep.get(d.i) < k ? 1 : 0))
        .style("pointer-events", (d) => (G.firstStep.get(d.i) <= k ? null : "none"));
      const t = new Date(+start + k * G.stepMin * MIN);
      marker.attr("x1", sx(t)).attr("x2", sx(t));
      slider.value = k;
      const h = (k * G.stepMin) / 60;
      part(root, "clock").value = `${fmtWhen(t)} · ${h < 1 ? "start" : `+${h % 1 ? h.toFixed(1) : h} h`}${isNight(t) ? " · night" : ""}`;
    };
    state.update();

    legend(part(root, "legend"), [
      { label: "Burning in this half hour", color: fireColor(state.fire) },
      { label: "Burned earlier", color: "var(--burned)" },
      { label: "Final perimeter", kind: "outline" },
      ...(fire.origin ? [{ label: "Reported origin", kind: "ring" }] : []),
    ]);
  }

  function setStep(k) { state.step = k; state.update?.(); }

  function stop() {
    state.timer?.stop();
    state.timer = null;
    playBtn.setAttribute("aria-pressed", "false");
    playBtn.setAttribute("aria-label", "Play");
  }

  function play() {
    const G = data.growth[state.fire];
    if (state.step >= G.frames.length - 1) setStep(0);
    playBtn.setAttribute("aria-pressed", "true");
    playBtn.setAttribute("aria-label", "Pause");
    // With reduced motion the replay still runs when asked for, but slowly.
    state.timer = d3.interval(() => {
      if (state.step >= G.frames.length - 1) { stop(); return; }
      setStep(state.step + 1);
    }, reducedMotion() ? 500 : 120);
  }

  segmented(part(root, "fire"), state.fire, (k) => { stop(); state.fire = k; state.step = 0; render(); });
  playBtn.addEventListener("click", () => (state.timer ? stop() : play()));
  slider.addEventListener("input", (e) => { stop(); setStep(+e.target.value); });
  render();
  return { resize: render };
}
