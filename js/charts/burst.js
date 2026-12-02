/* Two kinds of fire. x: the clock time of each fire's peak. y: the share of its four days'
   energy that came out in its busiest 24 hours. Hovering a fire draws its four days below. */
import { MIN, fmtClock, fmtDay, fmtHour, legend, nightRects, parseTime, part, svgFor, tooltip, width } from "../util.js";

const d3 = window.d3;
const color = (f) => (f.id === "palisades" || f.id === "eaton" ? `var(--${f.id})` : f.group === "wind" ? "var(--accent)" : "var(--other)");
const pct = (v) => `${Math.round(v * 100)}%`;
const clock = (h) => (h === 0 ? "midnight" : h === 12 ? "noon" : fmtClock(new Date(Date.UTC(2000, 0, 1, Math.floor(h), Math.round((h % 1) * 60)))));
/* "2:30 p.m." closes its own sentence: do not add a second full stop. */
const sentence = (t) => (t.endsWith(".") ? t : `${t}.`);
/* Where each label sits around its dot, chosen by hand so that none collide. */
const SIDE = { dixie: "left", bootleg: "right", park: "right", caldor: "right", camp: "right", woolsey: "left", marshall: "left",
               mountain: "left", kincade: "above", palisades: "left", eaton: "right" };

export function create(root, { library }) {
  const el = part(root, "chart");
  const detail = part(root, "detail");
  const fires = library.fires;
  const step = library.stepMin * MIN;
  let picked = fires.find((f) => f.id === "palisades") || fires[0];

  part(root, "sub").textContent = `Each dot is one fire over ${library.windowHours} hours. Across: local clock time of its highest half hour. Up: energy radiated in its busiest 24 hours as a share of all four days; 25% would mean spread evenly.`;
  const text = document.querySelector('[data-part-for="burst"]');
  if (text) {
    const of = (g) => fires.filter((f) => f.group === g);
    const summer = of("summer");
    const wind = of("wind").sort((a, b) => a.peakClock - b.peakClock);
    text.textContent = sentence(`The ${summer.length} summer fires all peaked between ${clock(d3.min(summer, (f) => f.peakClock))} and ${clock(d3.max(summer, (f) => f.peakClock))}`)
      + ` The ${wind.length} wind-driven fires peaked at ${wind.map((f) => clock(f.peakClock)).join(", ")}, and each released ${pct(d3.min(wind, (f) => f.best24h))} or more of its energy in one day.`;
  }

  function drawDetail() {
    const f = picked;
    const W = width(detail);
    const H = 118;
    const m = { top: 26, right: 12, bottom: 20, left: 32 };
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
    const t = (i) => new Date(+t0 + (i + 0.5) * step);
    g.append("path").datum(f.gw).style("fill", color(f)).style("fill-opacity", 0.25).style("stroke", color(f)).attr("stroke-width", 1.5)
      .attr("d", d3.area().defined((v) => v != null).x((_, i) => x(t(i))).y0(ih).y1((v) => y(v)));
    const head = g.append("text").attr("class", "label strong").attr("y", -10);
    head.append("tspan").text(`${f.name}, ${f.year}`);
    head.append("tspan").attr("class", "small").attr("dx", 8).text(W < 560 ? "GW over four days, night shaded" : `GW over four days · peak ${clock(f.peakClock)} · ${pct(f.best24h)} in its busiest 24 hours · night shaded`);
  }

  function render() {
    const W = width(el);
    const H = Math.round(Math.min(400, Math.max(300, W * 0.5)));
    const m = { top: 16, right: 20, bottom: 44, left: 48 };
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
    g.append("text").attr("class", "label small").attr("x", 6).attr("y", ih - 6).text("25%: spread evenly over four days");

    const node = g.selectAll("g.fire").data(fires).join("g").attr("class", "fire").attr("transform", (f) => `translate(${x(f.peakClock)},${y(f.best24h)})`);
    const dot = node.append("circle").attr("r", 7).style("fill", color).style("stroke", "var(--surface)").attr("stroke-width", 2);
    node.append("text").attr("class", (f) => `label halo ${f.year === 2025 ? "strong" : ""}`).attr("dy", (f) => (SIDE[f.id] === "above" ? "-1.1em" : "0.35em"))
      .attr("x", (f) => (SIDE[f.id] === "left" ? -12 : SIDE[f.id] === "above" ? -4 : 12)).attr("text-anchor", (f) => (SIDE[f.id] === "left" ? "end" : "start"))
      .text((f) => `${f.name} ${f.year}`);
    const mark = () => dot.attr("r", (f) => (f === picked ? 9 : 7)).style("stroke", (f) => (f === picked ? "var(--ink)" : "var(--surface)"));
    node.append("circle").attr("class", "hit").attr("r", 22).style("cursor", "pointer")
      .on("pointermove", (event, f) => {
        if (picked !== f) { picked = f; mark(); drawDetail(); }
        tooltip.show(event, `${f.name}, ${f.year}`, [
          ["Peak", `${f.peakGW} GW at ${clock(f.peakClock)}`],
          ["Busiest 24 hours", `${pct(f.best24h)} of four days’ energy`],
          ["Released at night", `${pct(f.nightShare)} (night was ${pct(f.nightHours)} of the hours)`],
          ["Place", f.place],
        ]);
      })
      .on("pointerleave", tooltip.hide);
    mark();
    drawDetail();

    legend(part(root, "legend"), [
      { label: "Summer fire", color: "var(--other)" },
      { label: "Wind-driven fire", color: "var(--accent)" },
      { label: "Palisades", color: "var(--palisades)" },
      { label: "Eaton", color: "var(--eaton)" },
    ]);
  }

  render();
  return { resize: render };
}
