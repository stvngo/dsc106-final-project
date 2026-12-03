/* Minutes from each fire's reported start to its first satellite detection. */
import { MAIN, MIN, fireColor, fmtClock, fmtDay, fmtWhen, parseTime, part, svgFor, tooltip, width, yTitle } from "../util.js";

const d3 = window.d3;

export function create(root, { data }) {
  const el = part(root, "chart");

  function render() {
    const rows = data.fires.filter((f) => f.firstSeenMin != null)
      .map((f) => ({ ...f, a: parseTime(f.reported[0]), b: parseTime(f.reported[1]) }))
      .sort((p, q) => p.a - q.a);
    const W = width(el);
    const m = { top: 8, right: 56, bottom: 40, left: W < 480 ? 112 : 152 };
    const rowH = 34;
    const ih = rows.length * rowH;
    const H = m.top + m.bottom + ih;
    const iw = W - m.left - m.right;
    const g = svgFor(el, W, H).append("g").attr("transform", `translate(${m.left},${m.top})`);
    const x = d3.scaleLinear().domain([-5, Math.max(70, d3.max(rows, (d) => d.firstSeenMin) + 10)]).range([0, iw]);
    const y = d3.scaleBand().domain(rows.map((d) => d.id)).range([0, ih]).padding(0.4);

    g.append("g").attr("class", "grid").call(d3.axisBottom(x).ticks(W < 480 ? 4 : 8).tickSize(ih).tickFormat(""));
    g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`).call(d3.axisBottom(x).ticks(W < 480 ? 4 : 8));
    g.append("text").attr("class", "label").attr("x", iw / 2).attr("y", ih + 34).attr("text-anchor", "middle")
      .text("Minutes after the earliest reported start");
    yTitle(g, "Fire (date reported)", m.left, ih);
    g.append("line").attr("class", "annot").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", ih);

    const row = g.selectAll("g.row").data(rows).join("g").attr("class", "row")
      .attr("transform", (d) => `translate(0,${y(d.id) + y.bandwidth() / 2})`);
    row.append("rect").attr("class", "hit").attr("x", -m.left).attr("y", -rowH / 2).attr("width", iw + m.left + m.right).attr("height", rowH)
      .on("pointermove", (event, d) => tooltip.show(event, d.name, [
        ["Reported start", d.b - d.a > 0 ? `${fmtWhen(d.a)} to ${fmtClock(d.b)}` : fmtWhen(d.a)],
        ["First satellite scan", fmtWhen(parseTime(d.firstSeen))],
        ["Gap", `${d.firstSeenMin} min after the earliest report`],
      ]))
      .on("pointerleave", tooltip.hide);
    row.append("line").attr("x1", x(0)).attr("x2", (d) => x(Math.max(0.6, (d.b - d.a) / MIN)))
      .style("stroke", "var(--range)").attr("stroke-width", 8).attr("stroke-linecap", "round").attr("pointer-events", "none");
    row.append("circle").attr("cx", (d) => x(d.firstSeenMin)).attr("r", 6).style("fill", (d) => fireColor(d.id))
      .style("stroke", "var(--surface)").attr("stroke-width", 2).attr("pointer-events", "none");
    row.append("text").attr("class", "label").attr("x", (d) => x(d.firstSeenMin) + 10).attr("dy", "0.35em")
      .attr("pointer-events", "none").text((d) => `+${d.firstSeenMin} min`);
    row.append("text").attr("class", (d) => `label ${MAIN.includes(d.id) ? "strong" : ""}`).attr("x", -10).attr("dy", "0.35em")
      .attr("text-anchor", "end").attr("pointer-events", "none").text((d) => `${d.name} (${fmtDay(d.a)})`);
  }

  render();
  return { resize: render };
}
