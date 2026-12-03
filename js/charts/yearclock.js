/* A year of fire across the lower 48 states: one column per day of 2025, one row per hour of the day. */
import { clamp, ease, fmtHour, part, reducedMotion, tooltip, width } from "../util.js";

const d3 = window.d3;
const fmtDate = d3.utcFormat("%b %-d");
const fmtMonth = d3.utcFormat("%b");

export function create(root, { us: west, sky }) {
  const el = part(root, "chart");
  const days = west.days.map((s) => new Date(`${s}T00:00Z`));
  const N = days.length;
  const flat = west.grid.flat().filter((v) => v != null);
  const vmax = d3.quantile(flat.slice().sort(d3.ascending), 0.998);
  const tone = (v) => sky.ramp(Math.sqrt(clamp(v / vmax)));
  const peak = d3.max(flat);
  const dayIndex = (iso) => west.days.indexOf(iso);
  const HIGHLIGHTS = {
    spring: [{ d0: dayIndex("2025-02-15"), d1: dayIndex("2025-05-01"), h0: 10, h1: 19, label: "Mid-February to April, 10 a.m. to 7 p.m." }],
    summer: [{ d0: dayIndex("2025-07-01"), d1: dayIndex("2025-10-01"), h0: 12, h1: 21, label: "July to September, noon to 9 p.m." }],
    night: [{ d0: 0, d1: N, h0: 19, h1: 24, label: "7 p.m. to midnight" }, { d0: 0, d1: N, h0: 0, h1: 5, label: "Midnight to 5 a.m." }],
    january: [{ d0: dayIndex("2025-01-07"), d1: dayIndex("2025-01-09"), h0: 0, h1: 24, label: "Jan 7–8, Los Angeles" }],
  };
  let domain = [0, N];
  let step = "all";
  let timer = null;
  let S = null;

  const m = west.meta;
  part(root, "sub").textContent = `Mean fire radiative power in each hour, summed over the lower 48 states. GOES-East, one scan every 30 minutes, ${m.year} (${d3.format(",")(m.scans)} scans). Each pixel is placed at its own local solar time. Colour on a square-root scale.`;
  const stops = d3.range(0, 1.01, 0.1).map((t) => `${sky.ramp(Math.sqrt(t))} ${t * 100}%`);
  const lg = d3.select(part(root, "legend"));
  const drawLegend = () => {
    lg.selectAll("*").remove();
    const item = lg.append("span").attr("class", "item");
    item.append("span").text("0");
    item.append("span").attr("class", "swatch ramp").style("background", `linear-gradient(90deg, ${d3.range(0, 1.01, 0.1).map((t) => sky.ramp(Math.sqrt(t))).join(",")})`);
    item.append("span").text(`${Math.round(vmax)} GW or more (highest hour: ${Math.round(peak)} GW)`);
    lg.append("span").attr("class", "item").call((s) => { s.append("span").attr("class", "swatch outline"); s.append("span").text("No scan"); });
  };
  const share = part(root.closest(".scrolly"), "night-share");
  if (share) share.textContent = `Over the whole year, only ${Math.round(west.nightShare * 100)}% of the country’s fire energy came out between 7 p.m. and 5 a.m.`;

  // The strongest night-time hour of the year (7 p.m. to 5 a.m.), for the January card.
  const top = part(root.closest(".scrolly"), "night-top");
  if (top) {
    const NIGHT = [19, 20, 21, 22, 23, 0, 1, 2, 3, 4];
    const best = d3.greatest(d3.cross(d3.range(N), NIGHT), ([d, h]) => west.grid[d][h] ?? -1);
    top.textContent = `The most powerful night-time hour anywhere in the lower 48 states in ${m.year} was ${fmtHour(best[1])} on ${d3.utcFormat("%B %-d")(days[best[0]])}.`;
  }

  function build() {
    const W = width(el);
    const H = Math.round(clamp(W * 0.44, 230, window.innerHeight - 320));
    const mg = { top: 8, right: 8, bottom: 24, left: 46 };
    const dpr = window.devicePixelRatio || 1;
    el.replaceChildren();
    el.style.position = "relative";
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = `${H}px`;
    el.append(canvas);
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).style("position", "absolute").style("inset", 0);
    const g = svg.append("g").attr("transform", `translate(${mg.left},${mg.top})`);
    const iw = W - mg.left - mg.right;
    const ih = H - mg.top - mg.bottom;
    const y = d3.scaleLinear().domain([0, 24]).range([0, ih]);
    g.append("g").attr("class", "axis y bare").call(d3.axisLeft(y).tickValues([0, 6, 12, 18, 24]).tickFormat((h) => (h === 12 ? "noon" : fmtHour(h % 24))));
    S = { W, H, mg, iw, ih, y, dpr, ctx: canvas.getContext("2d"), xAxis: g.append("g").attr("class", "axis x bare").attr("transform", `translate(0,${ih})`), marks: g.append("g") };
    g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih)
      .on("pointermove", (event) => {
        const [px, py] = d3.pointer(event);
        const i = clamp(Math.floor(domain[0] + (px / iw) * (domain[1] - domain[0])), 0, N - 1);
        const h = clamp(Math.floor(y.invert(py)), 0, 23);
        const v = west.grid[i][h];
        tooltip.show(event, `${fmtDate(days[i])}, ${fmtHour(h)} to ${fmtHour((h + 1) % 24)}`, [["Fire power, lower 48 states", v == null ? "no scan" : `${v.toFixed(1)} GW`]]);
      })
      .on("pointerleave", tooltip.hide);
    draw();
  }

  function draw() {
    if (!S) return;
    const { ctx, mg, iw, ih, y, dpr } = S;
    const [a, b] = domain;
    const x = (i) => ((i - a) / (b - a)) * iw;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, S.W, S.H);
    ctx.save();
    ctx.translate(mg.left, mg.top);
    ctx.beginPath(); ctx.rect(0, 0, iw, ih); ctx.clip();
    const cw = iw / (b - a);
    const ch = ih / 24;
    const gap = cw > 6 ? 1 : 0;
    for (let i = Math.max(0, Math.floor(a)); i < Math.min(N, Math.ceil(b)); i++) {
      for (let h = 0; h < 24; h++) {
        const v = west.grid[i][h];
        if (v == null) continue;
        ctx.fillStyle = tone(v);
        ctx.fillRect(x(i), y(h), cw - gap + (gap ? 0 : 0.6), ch - gap + (gap ? 0 : 0.6));
      }
    }
    ctx.restore();

    // Month ticks for the whole year, day ticks when zoomed in.
    const zoomed = b - a < 70;
    const ticks = d3.range(N).filter((i) => i >= a && i < b && (zoomed ? days[i].getUTCDate() % 7 === 1 : days[i].getUTCDate() === 1));
    S.xAxis.selectAll("text").data(ticks, (i) => i).join("text").attr("class", "label")
      .attr("x", (i) => x(i) + (zoomed ? cw / 2 : 2)).attr("y", 16).attr("text-anchor", zoomed ? "middle" : "start")
      .text((i) => (zoomed ? fmtDate(days[i]) : (S.W < 520 ? fmtMonth(days[i])[0] : fmtMonth(days[i]))));

    const hl = (HIGHLIGHTS[step] || []).filter((d) => d.d0 >= 0);
    // Boxes are keyed by their label, so a box fades in when its step starts and out when it ends.
    const fade = reducedMotion() ? 0 : 450;
    const box = S.marks.selectAll("g.hl").data(hl, (d) => d.label).join(
      (enter) => {
        const e = enter.append("g").attr("class", "hl").style("opacity", 0);
        e.append("rect").style("fill", "none").style("stroke", "var(--ink)").attr("stroke-width", 1.5).attr("rx", 2);
        e.append("text").attr("class", "label strong halo");
        e.transition("fade").duration(fade).style("opacity", 1);
        return e;
      },
      (update) => update,
      // Leaving boxes drop the class so that redraws during a zoom do not restart their fade.
      (exit) => exit.classed("hl", false).transition("fade").duration(fade * 0.7).style("opacity", 0).remove(),
    );
    box.select("rect").attr("x", (d) => clamp(x(d.d0), 0, iw)).attr("width", (d) => Math.max(0, clamp(x(d.d1), 0, iw) - clamp(x(d.d0), 0, iw)))
      .attr("y", (d) => y(d.h0)).attr("height", (d) => y(d.h1) - y(d.h0));
    box.select("text").text((d) => d.label)
      .attr("x", (d) => (step === "january" ? clamp(x(d.d1), 0, iw) + 8 : clamp(x(d.d0), 0, iw) + 6))
      .attr("y", (d) => (step === "january" ? y(2) : y(d.h0) + 15));
  }

  function zoomTo(target) {
    timer?.stop();
    const from = domain.slice();
    if (reducedMotion() || (from[0] === target[0] && from[1] === target[1])) { domain = target; draw(); return; }
    timer = d3.timer((elapsed) => {
      const t = ease(clamp(elapsed / 1100));
      domain = [from[0] + (target[0] - from[0]) * t, from[1] + (target[1] - from[1]) * t];
      draw();
      if (elapsed >= 1100) timer.stop();
    });
  }

  sky.onChange(() => { drawLegend(); draw(); });
  drawLegend();
  build();
  return {
    resize: build,
    step(name) {
      step = name || "all";
      zoomTo(step === "january" ? [0, 31] : [0, N]);
      draw();
    },
  };
}
