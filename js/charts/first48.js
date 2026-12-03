/* The first 48 hours: Palisades and Eaton, or GOES-18 against GOES-16. */
import { MIN, fmtClock, fmtWhen, hourTicks, legend, nightRects, parseTime, part, segmented, svgFor, tooltip, width } from "../util.js";

const d3 = window.d3;

const TEXT = {
  fires: ["Both fires burned hardest after dark, then dropped before dawn",
          "Fire radiative power in gigawatts, 30-minute averages of GOES-18 5-minute scans, from 8 a.m. January 7. Pixels matched to each fire's final perimeter."],
  check: ["A second satellite saw the same peak and the same drop",
          "All fire pixels in the Los Angeles area, gigawatts, 30-minute averages. Only pixels with a reported power value, so both lines sit below the filled totals. Correlation 0.96."],
};

export function create(root, { data }) {
  const el = part(root, "chart");
  const F = data.first48;
  let mode = "fires";

  function render() {
    part(root, "title").textContent = TEXT[mode][0];
    part(root, "sub").textContent = TEXT[mode][1];
    const t0 = parseTime(F.start);
    const n = F.palisades.length;
    const times = d3.range(n).map((i) => new Date(+t0 + (i + 0.5) * F.stepMin * MIN));
    const series = mode === "fires"
      ? [{ label: "Palisades", values: F.palisades, color: "var(--palisades)" },
         { label: "Eaton", values: F.eaton, color: "var(--eaton)" }]
      : [{ label: "GOES-18, from the west", values: F.g18, color: "var(--ink)" },
         { label: "GOES-16, from the east", values: F.g16, color: "var(--muted)", dash: "5 3" }];
    const W = width(el);
    const H = Math.round(Math.min(380, Math.max(240, W * 0.48)));
    const m = { top: 24, right: 16, bottom: 44, left: 40 };
    const iw = W - m.left - m.right;
    const ih = H - m.top - m.bottom;
    const g = svgFor(el, W, H).append("g").attr("transform", `translate(${m.left},${m.top})`);
    const x = d3.scaleUtc().domain([t0, new Date(+t0 + n * F.stepMin * MIN)]).range([0, iw]);
    const y = d3.scaleLinear().domain([0, d3.max(series, (s) => d3.max(s.values)) * 1.15]).range([ih, 0]).nice();

    nightRects(g, F.nights, x, ih);
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));
    g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5));
    const xa = g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(x).ticks(d3.utcHour.every(W < 520 ? 12 : 6)));
    hourTicks(xa);
    g.append("text").attr("class", "label small").attr("x", 0).attr("y", -10).text("Gigawatts");

    if (mode === "fires") {
      for (const k of ["palisades", "eaton"]) {
        const f = data.fires.find((d) => d.id === k);
        const t = parseTime(f.reported[0]);
        g.append("line").attr("class", "annot").attr("x1", x(t)).attr("x2", x(t)).attr("y1", 0).attr("y2", ih);
        g.append("text").attr("class", "label small halo").attr("x", x(t) + 4).attr("y", k === "palisades" ? 10 : 24)
          .text(`${f.name} reported ${fmtClock(t)}`);
      }
    }

    const line = d3.line().defined((v) => v != null).x((_, i) => x(times[i])).y((v) => y(v));
    for (const s of series) {
      g.append("path").datum(s.values).attr("d", line).style("fill", "none").style("stroke", s.color)
        .attr("stroke-width", 2).attr("stroke-dasharray", s.dash || null);
      if (mode === "fires") {
        const i = d3.maxIndex(s.values);
        g.append("text").attr("class", "label strong halo").attr("x", x(times[i]) + 6).attr("y", y(s.values[i]) - 4)
          .text(`${s.label}, ${s.values[i].toFixed(0)} GW`);
      }
    }

    const cross = g.append("line").attr("class", "crosshair").attr("y1", 0).attr("y2", ih).style("opacity", 0);
    g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih)
      .on("pointermove", (event) => {
        const i = Math.max(0, Math.min(n - 1, Math.floor((x.invert(d3.pointer(event)[0]) - t0) / (F.stepMin * MIN))));
        cross.attr("x1", x(times[i])).attr("x2", x(times[i])).style("opacity", 1);
        const a = new Date(+t0 + i * F.stepMin * MIN);
        tooltip.show(event, `${fmtWhen(a)} to ${fmtClock(new Date(+a + F.stepMin * MIN))}`,
          series.map((s) => [s.label, s.values[i] == null ? "no scan" : `${s.values[i].toFixed(1)} GW`]));
      })
      .on("pointerleave", () => { cross.style("opacity", 0); tooltip.hide(); });

    legend(part(root, "legend"), [...series.map((s) => ({ label: s.label, color: s.color, kind: s.dash ? "dash" : "line" })),
      { label: "Night", color: "var(--night)" }]);
  }

  segmented(part(root, "toggle"), mode, (k) => { mode = k; render(); });
  render();
  return { resize: render };
}
