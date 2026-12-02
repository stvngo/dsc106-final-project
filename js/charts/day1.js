/* First ten days of the three large fires: cumulative share of energy, or power. */
import { MAIN, fireColor, legend, part, segmented, svgFor, tooltip, width } from "../util.js";

const d3 = window.d3;

const TEXT = {
  cum: ["Palisades released half of its energy in the first 24 hours",
        "Cumulative share of each fire's total radiated energy, by hour since its reported start. Energy is hourly average power added up over time."],
  gw: ["After day one, each fire settles into smaller daytime pulses",
       "Fire radiative power in gigawatts, hourly average of 5-minute scans, by hour since each fire's reported start."],
};

export function create(root, { data, NAME }) {
  const el = part(root, "chart");
  let mode = "cum";

  function render() {
    part(root, "title").textContent = TEXT[mode][0];
    part(root, "sub").textContent = TEXT[mode][1];
    const W = width(el);
    const H = Math.round(Math.min(360, Math.max(240, W * 0.45)));
    const m = { top: 24, right: 16, bottom: 40, left: 44 };
    const iw = W - m.left - m.right;
    const ih = H - m.top - m.bottom;
    const g = svgFor(el, W, H).append("g").attr("transform", `translate(${m.left},${m.top})`);
    const series = MAIN.map((k) => ({ key: k, values: data.daily[k][mode] }));
    const n = d3.max(series, (s) => s.values.length);
    const x = d3.scaleLinear().domain([0, 10]).range([0, iw]);
    const y = mode === "cum"
      ? d3.scaleLinear().domain([0, 100]).range([ih, 0])
      : d3.scaleLinear().domain([0, d3.max(series, (s) => d3.max(s.values)) * 1.1]).range([ih, 0]).nice();

    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));
    g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(5).tickFormat((v) => (mode === "cum" ? `${v}%` : v)));
    g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(10));
    g.append("text").attr("class", "label").attr("x", iw / 2).attr("y", ih + 34).attr("text-anchor", "middle").text("Days after the reported start");
    g.append("text").attr("class", "label small").attr("x", 0).attr("y", -10).text(mode === "cum" ? "Share of total energy released so far" : "Gigawatts");
    g.append("line").attr("class", "annot").attr("x1", x(1)).attr("x2", x(1)).attr("y1", 0).attr("y2", ih);
    g.append("text").attr("class", "label small").attr("x", x(1) + 4).attr("y", ih - 6).text("end of day 1");

    const xi = (i) => x((i + (mode === "gw" ? 0.5 : 1)) / 24);
    const line = d3.line().defined((v) => v != null).x((_, i) => xi(i)).y((v) => y(v));
    for (const s of series) {
      g.append("path").datum(s.values).attr("d", line).style("fill", "none").style("stroke", fireColor(s.key)).attr("stroke-width", 2);
      if (mode === "cum") {
        const v = s.values[23];
        g.append("circle").attr("cx", x(1)).attr("cy", y(v)).attr("r", 4.5).style("fill", fireColor(s.key)).style("stroke", "var(--surface)").attr("stroke-width", 2);
        g.append("text").attr("class", "label strong halo").attr("x", x(1) + 9).attr("y", y(v)).attr("dy", s.key === "hughes" ? "1em" : "0.35em")
          .text(`${NAME[s.key]} ${v >= 99.5 ? v.toFixed(1) : v.toFixed(0)}%`);
      } else {
        const i = d3.maxIndex(s.values);
        g.append("text").attr("class", "label strong halo").attr("x", xi(i) + 6).attr("y", y(s.values[i]) - 4).text(NAME[s.key]);
      }
    }

    const cross = g.append("line").attr("class", "crosshair").attr("y1", 0).attr("y2", ih).style("opacity", 0);
    g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih)
      .on("pointermove", (event) => {
        const i = Math.max(0, Math.min(n - 1, Math.floor(x.invert(d3.pointer(event)[0]) * 24)));
        cross.attr("x1", xi(i)).attr("x2", xi(i)).style("opacity", 1);
        tooltip.show(event, `Day ${Math.floor(i / 24) + 1}, hour ${(i % 24) + 1}`, series.map((s) => [NAME[s.key],
          s.values[i] == null ? "n/a" : mode === "cum" ? `${s.values[i].toFixed(0)}% released` : `${s.values[i].toFixed(1)} GW`]));
      })
      .on("pointerleave", () => { cross.style("opacity", 0); tooltip.hide(); });

    legend(part(root, "legend"), MAIN.map((k) => ({ label: NAME[k], color: fireColor(k), kind: "line" })));
  }

  segmented(part(root, "toggle"), mode, (k) => { mode = k; render(); });
  render();
  return { resize: render };
}
