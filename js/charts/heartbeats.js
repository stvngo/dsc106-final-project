/* Small multiples: four days of fire power for each fire in a group, nights shaded.
   Hovering one panel marks the same clock time in all of them. */
import { MIN, fmtClock, fmtDay, nightRects, parseTime, part, tooltip, width } from "../util.js";

const d3 = window.d3;
const COLOR = { palisades: "var(--palisades)", eaton: "var(--eaton)" };

export function create(root, { library }) {
  const el = part(root, "chart");
  const group = root.dataset.group;
  const fires = library.fires.filter((f) => f.group === group && !(group === "wind" && COLOR[f.id]))
    .sort((a, b) => a.year - b.year || a.name.localeCompare(b.name));
  const step = library.stepMin * MIN;
  const n = fires[0].gw.length;
  const sats = [...new Set(fires.map((f) => f.satellite))].join(" and ");
  part(root, "sub").textContent = `Fire radiative power in gigawatts, 30-minute averages of 5-minute scans (${sats}), for ${library.windowHours} hours from local midnight. Each panel is scaled to its own peak. Shaded: sun below the horizon at the fire.`;

  function render() {
    const W = width(el);
    const cols = W > 720 ? 2 : 1;
    const gap = 20;
    const pw = (W - gap * (cols - 1)) / cols;
    const ph = 150;
    const m = { top: 30, right: 10, bottom: 22, left: 30 };
    const rows = Math.ceil(fires.length / cols);
    const H = rows * ph + (rows - 1) * 14;
    d3.select(el).selectAll("*").remove();
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
    const iw = pw - m.left - m.right;
    const ih = ph - m.top - m.bottom;
    const crosses = [];

    fires.forEach((f, k) => {
      const g = svg.append("g").attr("transform", `translate(${(k % cols) * (pw + gap) + m.left},${Math.floor(k / cols) * (ph + 14) + m.top})`);
      const t0 = parseTime(f.start);
      const x = d3.scaleUtc().domain([t0, new Date(+t0 + n * step)]).range([0, iw]);
      const y = d3.scaleLinear().domain([0, f.peakGW * 1.08]).range([ih, 0]);
      nightRects(g, f.nights, x, ih);
      g.append("line").attr("class", "annot").attr("x2", iw).attr("y1", ih).attr("y2", ih);
      g.append("g").attr("class", "axis x bare").attr("transform", `translate(0,${ih})`)
        .call(d3.axisBottom(x).ticks(d3.utcDay.every(1)).tickFormat(fmtDay).tickSize(0).tickPadding(6))
        .selectAll("text").attr("text-anchor", "start").filter((d) => x(d) > iw - 30).remove();
      g.append("g").attr("class", "axis y bare").call(d3.axisLeft(y).tickValues([0, f.peakGW]).tickFormat((v) => (v ? v.toFixed(v < 10 ? 1 : 0) : "0")).tickSize(0).tickPadding(4));
      const t = (i) => new Date(+t0 + (i + 0.5) * step);
      const color = "var(--ink)";
      g.append("path").datum(f.gw).style("fill", color).style("fill-opacity", 0.12)
        .attr("d", d3.area().defined((v) => v != null).x((_, i) => x(t(i))).y0(ih).y1((v) => y(v)));
      g.append("path").datum(f.gw).style("fill", "none").style("stroke", color).attr("stroke-width", 1.6)
        .attr("d", d3.line().defined((v) => v != null).x((_, i) => x(t(i))).y((v) => y(v)));
      const head = g.append("text").attr("class", "label strong").attr("y", -14);
      head.append("tspan").text(`${f.name}, ${f.year}`);
      head.append("tspan").attr("class", "small").attr("dx", 8).text(`${f.place} · peak ${f.peakGW} GW`);
      const pk = parseTime(f.peakTime);
      g.append("circle").attr("cx", x(new Date(+pk + step / 2))).attr("cy", y(f.peakGW)).attr("r", 3.5).style("fill", "var(--accent)").style("stroke", "var(--surface)").attr("stroke-width", 1.5);
      const cross = g.append("line").attr("class", "crosshair").attr("y1", 0).attr("y2", ih).style("opacity", 0);
      crosses.push({ cross, x, t0 });
      g.append("rect").attr("class", "hit").attr("width", iw).attr("height", ih)
        .on("pointermove", (event) => {
          const i = Math.max(0, Math.min(n - 1, Math.floor((x.invert(d3.pointer(event)[0]) - t0) / step)));
          for (const c of crosses) {
            const cx = c.x(new Date(+c.t0 + (i + 0.5) * step));
            c.cross.attr("x1", cx).attr("x2", cx).style("opacity", 1);
          }
          const at = new Date(+t0 + i * step);
          tooltip.show(event, `Day ${Math.floor(i / 48) + 1}, ${fmtClock(at)}`,
            fires.map((o) => [`${o.name}, ${o.year}`, o.gw[i] == null ? "no scan" : `${o.gw[i].toFixed(1)} GW`]));
        })
        .on("pointerleave", () => { crosses.forEach((c) => c.cross.style("opacity", 0)); tooltip.hide(); });
    });
  }

  render();
  return { resize: render };
}
