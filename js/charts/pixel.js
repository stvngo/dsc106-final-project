/* One satellite pixel at its true proportions, holding the average number of buildings
   destroyed per Palisades fire pixel. */
import { fmtInt, part, svgFor, width } from "../util.js";

const d3 = window.d3;

export function create(root, { data, facts }) {
  const el = part(root, "chart");
  const [kmW, kmH] = data.meta.pixelKm;
  const pixels = data.fires.find((f) => f.id === "palisades").pixels;
  const n = Math.round(facts.palisades.destroyed / pixels);
  part(root, "source").textContent = `${fmtInt(facts.palisades.destroyed)} buildings destroyed (${facts.palisades.source}) ÷ ${pixels} pixels = ${n}.`;

  function render() {
    const W = width(el);
    const m = { top: 30, right: 20, bottom: 12, left: 64 };
    const boxW = Math.min(W - m.left - m.right, 270);
    const boxH = boxW * (kmH / kmW);
    const H = m.top + boxH + m.bottom;
    const svg = svgFor(el, W, H);
    const g = svg.append("g").attr("transform", `translate(${(W - boxW - m.left - m.right) / 2 + m.left},${m.top})`);
    g.append("rect").attr("width", boxW).attr("height", boxH).attr("rx", 2)
      .style("fill", "var(--palisades)").style("fill-opacity", 0.14).style("stroke", "var(--palisades)").attr("stroke-width", 1.5);

    const cols = Math.ceil(Math.sqrt(n * (kmW / kmH)));
    const rows = Math.ceil(n / cols);
    const cw = boxW / (cols + 1);
    const ch = boxH / (rows + 1);
    const s = Math.min(cw, ch) * 0.46;
    g.selectAll("rect.unit").data(d3.range(n)).join("rect").attr("class", "unit")
      .attr("x", (i) => (i % cols + 1) * cw - s / 2).attr("y", (i) => (Math.floor(i / cols) + 1) * ch - s / 2)
      .attr("width", s).attr("height", s).attr("rx", 1).style("fill", "var(--ink)");

    // dimensions
    g.append("line").attr("class", "annot").attr("x1", 0).attr("x2", boxW).attr("y1", -10).attr("y2", -10);
    g.append("text").attr("class", "label").attr("x", boxW / 2).attr("y", -16).attr("text-anchor", "middle").text(`${kmW.toFixed(1)} km`);
    g.append("line").attr("class", "annot").attr("x1", -10).attr("x2", -10).attr("y1", 0).attr("y2", boxH);
    g.append("text").attr("class", "label").attr("x", -16).attr("y", boxH / 2).attr("text-anchor", "end").attr("dy", "0.35em").text(`${kmH.toFixed(1)} km`);
  }

  render();
  return { resize: render };
}
