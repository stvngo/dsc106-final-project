/* Two kinds of fire. x: the clock time of each fire's peak. y: the share of its four days'
   energy that came out in its busiest 24 hours. Hovering a fire draws its four days below.
   The chart is pinned in a scrolly; each text card calls step() to change what it emphasises. */
import { MIN, clamp, fmtClock, fmtDay, fmtHour, legend, nightRects, parseTime, part, reducedMotion, svgFor, tooltip, width, yTitle } from "../util.js";

const d3 = window.d3;
const color = (f) => (f.id === "palisades" || f.id === "eaton" ? `var(--${f.id})` : f.group === "wind" ? "var(--accent)" : "var(--other)");
const pct = (v) => `${Math.round(v * 100)}%`;
const clock = (h) => (h === 0 ? "midnight" : h === 12 ? "noon" : fmtClock(new Date(Date.UTC(2000, 0, 1, Math.floor(h), Math.round((h % 1) * 60)))));
/* "2:30 p.m." closes its own sentence: do not add a second full stop. */
const sentence = (t) => (t.endsWith(".") ? t : `${t}.`);
/* Where each label sits around its dot, chosen by hand so that none collide. */
const SIDE = { dixie: "left", bootleg: "right", park: "right", caldor: "right", camp: "right", woolsey: "left", marshall: "left",
               mountain: "left", kincade: "below", palisades: "left", eaton: "right" };

export function create(root, { library }) {
  const el = part(root, "chart");
  const detail = part(root, "detail");
  const fires = library.fires;
  const step = library.stepMin * MIN;
  let picked = fires.find((f) => f.id === "palisades") || fires[0];
  let stepName = "all";
  let S = null;                       // selections from the last render, for step()
  const of = (g) => fires.filter((f) => f.group === g);
  const summer = of("summer");
  const wind = of("wind").sort((a, b) => a.peakClock - b.peakClock);
  const summerHours = [d3.min(summer, (f) => f.peakClock), d3.max(summer, (f) => f.peakClock)];
  const windFloor = d3.min(wind, (f) => f.best24h);
  const byId = (id) => fires.find((f) => f.id === id);
  /* What each card shows: how strongly each fire is drawn, and which fire fills the chart below. */
  const STEPS = {
    all: { alpha: () => 1, example: "palisades" },
    summer: { alpha: (f) => (f.group === "summer" ? 1 : 0.12), example: "dixie" },
    wind: { alpha: (f) => (f.group === "wind" ? 1 : 0.12), example: "camp" },
    caldor: { alpha: (f) => (f.id === "caldor" ? 1 : f.group === "wind" ? 0.45 : 0.12), example: "caldor" },
  };

  part(root, "sub").textContent = "Each circle is one fire. Across: the hour it peaked. Up: share of its four days’ energy released in its busiest 24 hours. Circle area: peak power.";
  const summerText = document.querySelector('[data-part-for="burst-summer"]');
  if (summerText) summerText.textContent = sentence(`The ${summer.length} summer fires all peaked between ${clock(summerHours[0])} and ${clock(summerHours[1])}`);
  const windText = document.querySelector('[data-part-for="burst-wind"]');
  if (windText) {
    windText.textContent = `The ${wind.length} wind-driven fires peaked at ${wind.map((f) => clock(f.peakClock)).join(", ")}, `
      + `and each released ${pct(windFloor)} or more of its energy in one day.`;
  }

  function drawDetail() {
    const f = picked;
    const W = width(detail);
    const H = 118;
    const m = { top: 26, right: 12, bottom: 20, left: 48 };
    const iw = W - m.left - m.right;
    const ih = H - m.top - m.bottom;
    const g = svgFor(detail, W, H).append("g").attr("transform", `translate(${m.left},${m.top})`);
    const t0 = parseTime(f.start);
    const x = d3.scaleUtc().domain([t0, new Date(+t0 + f.gw.length * step)]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, f.peakGW * 1.08]).range([ih, 0]);
    nightRects(g, f.nights, x, ih);
    g.append("line").attr("class", "annot").attr("x2", iw).attr("y1", ih).attr("y2", ih);
    g.append("g").attr("class", "axis x bare").attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).ticks(d3.utcDay.every(1)).tickFormat(fmtDay).tickSize(0).tickPadding(5)).selectAll("text").attr("text-anchor", "start").filter((d) => x(d) > iw - 30).remove();
    g.append("g").attr("class", "axis y bare").call(d3.axisLeft(y).tickValues([0, f.peakGW]).tickFormat((v) => (v ? `${v}` : "0")).tickSize(0).tickPadding(4));
    yTitle(g, "Power (GW)", m.left, ih, "label small");
    const t = (i) => new Date(+t0 + (i + 0.5) * step);
    g.append("path").datum(f.gw).style("fill", color(f)).style("fill-opacity", 0.25).style("stroke", color(f)).attr("stroke-width", 1.5)
      .attr("d", d3.area().defined((v) => v != null).x((_, i) => x(t(i))).y0(ih).y1((v) => y(v)));
    const head = g.append("text").attr("class", "label strong").attr("y", -10);
    head.append("tspan").text(`${f.name}, ${f.year}`);
    head.append("tspan").attr("class", "small").attr("dx", 8).text(W < 560 ? "GW over four days, night shaded" : `GW over four days · peak ${clock(f.peakClock)} · ${pct(f.best24h)} in its busiest 24 hours · night shaded`);
    // Hover: the time and power under the pointer.
    const cross = g.append("line").attr("class", "crosshair").attr("y1", 0).attr("y2", ih).style("opacity", 0);
    const dot = g.append("circle").attr("r", 3.5).style("fill", color(f)).style("stroke", "var(--surface)").attr("stroke-width", 1.5).style("opacity", 0).attr("pointer-events", "none");
    g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih)
      .on("pointermove", (event) => {
        const i = Math.max(0, Math.min(f.gw.length - 1, Math.floor((x.invert(d3.pointer(event)[0]) - t0) / step)));
        const v = f.gw[i];
        cross.attr("x1", x(t(i))).attr("x2", x(t(i))).style("opacity", 1);
        dot.attr("cx", x(t(i))).attr("cy", y(v ?? 0)).style("opacity", v == null ? 0 : 1);
        const at = new Date(+t0 + i * step);
        tooltip.show(event, `${f.name}, ${fmtDay(at)}, ${fmtClock(at)}`, [["Fire power", v == null ? "no scan" : `${v.toFixed(1)} GW`],
          ["Day", `${Math.floor(i / (86400000 / step)) + 1} of four`]]);
      })
      .on("pointerleave", () => { cross.style("opacity", 0); dot.style("opacity", 0); tooltip.hide(); });
  }

  function render() {
    const W = width(el);
    // The chart is pinned with its title and the four-day chart: leave room for them on screen.
    const H = Math.round(clamp(W * 0.5, 240, Math.min(400, window.innerHeight - 430)));
    const m = { top: 16, right: 20, bottom: 44, left: 64 };
    const iw = W - m.left - m.right;
    const ih = H - m.top - m.bottom;
    const g = svgFor(el, W, H).append("g").attr("transform", `translate(${m.left},${m.top})`);
    const x = d3.scaleLinear().domain([0, 24]).range([0, iw]);
    const y = d3.scaleLinear().domain([0.25, 1]).range([ih, 0]);
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).tickValues([0.25, 0.5, 0.75, 1]).tickSize(-iw).tickFormat(""));
    g.append("g").attr("class", "axis y").call(d3.axisLeft(y).tickValues([0.25, 0.5, 0.75, 1]).tickFormat(d3.format(".0%")));
    g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).tickValues(d3.range(0, 25, W < 520 ? 6 : 3)).tickFormat((h) => fmtHour(h % 24)));
    g.append("text").attr("class", "label").attr("x", iw / 2).attr("y", ih + 36).attr("text-anchor", "middle").text("Clock time of the fire’s peak");
    yTitle(g, ih > 250 ? "Share of four days’ energy in the busiest 24 hours" : "Energy in the busiest 24 hours", m.left, ih);
    g.append("text").attr("class", "label small").attr("x", 6).attr("y", ih - 6).text("25%: spread evenly over four days");

    // Bands for the summer and wind-driven cards, drawn under the circles.
    const pad = 0.4;
    const summerBand = g.append("g").attr("class", "burst-band").style("opacity", 0);
    summerBand.append("rect").attr("x", x(summerHours[0] - pad)).attr("width", x(summerHours[1] + pad) - x(summerHours[0] - pad)).attr("height", ih);
    summerBand.append("text").attr("class", "label strong halo").attr("x", x(summerHours[1] + pad) - 6).attr("y", ih - 8).attr("text-anchor", "end")
      .text(`Summer peaks: ${clock(summerHours[0])} to ${clock(summerHours[1])}`);
    const windBand = g.append("g").attr("class", "burst-band").style("opacity", 0);
    windBand.append("rect").attr("y", y(1) - 14).attr("width", iw).attr("height", y(windFloor) - y(1) + 22);
    windBand.append("text").attr("class", "label strong halo").attr("x", x(3.2)).attr("y", y(windFloor) + 24)
      .text(`${pct(windFloor)} or more of four days’ energy in one day`);

    // Circle area shows each fire's peak power.
    const R = d3.scaleSqrt().domain([0, d3.max(fires, (f) => f.peakGW)]).range([0, W < 560 ? 13 : 17]);
    const rad = (f) => Math.max(4, R(f.peakGW));
    // Largest first, so small fires stay on top and hoverable.
    const node = g.selectAll("g.fire").data(fires.slice().sort((a, b) => b.peakGW - a.peakGW)).join("g").attr("class", "fire")
      .attr("transform", (f) => `translate(${x(f.peakClock)},${y(f.best24h)})`);
    const dot = node.append("circle").attr("r", rad).style("fill", color).style("fill-opacity", 0.85).style("stroke", "var(--surface)").attr("stroke-width", 1.5);
    node.append("text").attr("class", (f) => `label halo ${f.year === 2025 ? "strong" : ""}`)
      .attr("y", (f) => (SIDE[f.id] === "above" ? -(rad(f) + 6) : SIDE[f.id] === "below" ? rad(f) + 12 : 0)).attr("dy", "0.35em")
      .attr("x", (f) => (SIDE[f.id] === "left" ? -(rad(f) + 5) : SIDE[f.id] === "above" || SIDE[f.id] === "below" ? -4 : rad(f) + 5))
      .attr("text-anchor", (f) => (SIDE[f.id] === "left" ? "end" : "start"))
      .text((f) => `${f.name} ${f.year}`);
    const mark = () => dot.attr("stroke-width", (f) => (f === picked ? 2.5 : 1.5)).style("stroke", (f) => (f === picked ? "var(--ink)" : "var(--surface)"));

    // Ring for the Caldor card.
    const caldor = byId("caldor");
    const ring = g.append("circle").attr("class", "burst-ring").style("opacity", 0).attr("pointer-events", "none");
    if (caldor) ring.attr("cx", x(caldor.peakClock)).attr("cy", y(caldor.best24h)).attr("r", rad(caldor) + 7);

    // Size key in the empty lower left of the plot.
    const key = g.append("g").attr("class", "size-key").attr("transform", `translate(14,${y(0.46)})`);
    key.append("text").attr("class", "label small").attr("y", -26).text("Circle area: peak power");
    let kx = 0;
    for (const v of [10, 50, 100]) {
      const r = R(v);
      key.append("circle").attr("cx", kx + r).attr("cy", 0).attr("r", r).style("fill", "none").style("stroke", "var(--ink-2)").attr("stroke-width", 1);
      key.append("text").attr("class", "label small").attr("x", kx + r).attr("y", r + 12).attr("text-anchor", "middle").text(`${v} GW`);
      kx += 2 * r + 28;
    }
    // Circles grow while hovered and return to their size afterwards.
    const grow = (el, f, on) => d3.select(el.parentNode).select("circle").interrupt("hover").transition("hover")
      .duration(reducedMotion() ? 0 : 140).attr("r", on ? rad(f) * 1.35 + 2 : rad(f));
    node.append("circle").attr("class", "hit").attr("r", (f) => Math.max(14, rad(f) + 6)).style("cursor", "pointer")
      .on("pointerenter", function (event, f) { grow(this, f, true); })
      .on("pointermove", (event, f) => {
        if (picked !== f) { picked = f; mark(); drawDetail(); }
        tooltip.show(event, `${f.name}, ${f.year}`, [
          ["Peak power", `${f.peakGW} GW at ${clock(f.peakClock)}`],
          ["Busiest 24 hours", `${pct(f.best24h)} of four days’ energy`],
          ["Released at night", `${pct(f.nightShare)} (night was ${pct(f.nightHours)} of the hours)`],
          ["Place", f.place],
        ]);
      })
      .on("pointerleave", function (event, f) { grow(this, f, false); tooltip.hide(); });
    S = { node, summerBand, windBand, ring, mark };
    mark();
    applyStep(false);

    legend(part(root, "legend"), [
      { label: "Summer fire", color: "var(--other)" },
      { label: "Wind-driven fire", color: "var(--accent)" },
      { label: "Palisades", color: "var(--palisades)" },
      { label: "Eaton", color: "var(--eaton)" },
    ]);
  }

  /* Shows a card's state: fades the fires the card is not about, shows its band, and puts its
     example fire in the four-day chart. */
  function applyStep(animate) {
    if (!S) return;
    const st = STEPS[stepName] || STEPS.all;
    const dur = animate && !reducedMotion() ? 500 : 0;
    S.node.transition("step").duration(dur).style("opacity", st.alpha);
    S.summerBand.transition("step").duration(dur).style("opacity", stepName === "summer" ? 1 : 0);
    S.windBand.transition("step").duration(dur).style("opacity", stepName === "wind" ? 1 : 0);
    S.ring.transition("step").duration(dur).style("opacity", stepName === "caldor" ? 1 : 0);
    picked = byId(st.example) || picked;
    S.mark();
    drawDetail();
  }

  render();
  return {
    resize: render,
    step(name) {
      const next = name || "all";
      if (next === stepName) return;
      stepName = next;
      applyStep(true);
    },
  };
}
