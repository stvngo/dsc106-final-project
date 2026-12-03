/* Every GOES-18 fire pixel around Los Angeles, January 7 to 31, at true size. */
import { MAIN, fireColor, fitProjection, fmtInt, fmtWhen, legend, parseTime, part, pixelPath, planarPath, svgFor, tooltip, width } from "../util.js";

import { laBase, scaleBar } from "../basemap.js";

const d3 = window.d3;

export function create(root, { data, NAME, context }) {
  const el = part(root, "chart");
  let focus = null;
  const group = (f) => (MAIN.includes(f) ? f : f === "none" ? "none" : "other");

  function render() {
    const W = width(el);
    const H = Math.round(W * 0.6);
    const proj = fitProjection([[-119.27, 33.93], [-117.85, 34.72]], W, H);
    const path = planarPath(proj);
    const svg = svgFor(el, W, H).attr("class", "map-frame");
    laBase(svg, proj, W, H, data, context);
    scaleBar(svg, proj, H, 10, 34.1);

    const pix = svg.append("g").selectAll("path").data(data.pixels).join("path")
      .attr("class", "pixel").attr("d", pixelPath(proj)).style("fill", (d) => fireColor(d.f)).style("fill-opacity", 0.88)
      .on("pointermove", (event, d) => tooltip.show(event, NAME[d.f] || "Not matched to a fire", [
        ["First seen", fmtWhen(parseTime(d.first))],
        ["Scans flagged", fmtInt(d.n)],
        ["Peak power", d.mw == null ? "n/a" : `${fmtInt(d.mw)} MW`],
      ]))
      .on("pointerleave", tooltip.hide);

    svg.append("g").selectAll("path").data(data.perimeters.features).join("path").attr("class", "perimeter").attr("d", path);

    // Labels beside each fire, on the side with open space.
    const side = { palisades: "below", eaton: "below", hughes: "left", kenneth: "left", hurst: "left",
                   lidia: "right", sunset: "below", auto: "right", laguna: "right" };
    const labels = svg.append("g");
    for (const f of data.fires) {
      if (!side[f.id]) continue;
      const pts = data.pixels.filter((p) => p.f === f.id).flatMap((p) => p.p.map(proj));
      if (!pts.length) continue;
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const [x0, x1, y0, y1] = [d3.min(xs), d3.max(xs), d3.min(ys), d3.max(ys)];
      const pos = { below: [(x0 + x1) / 2, y1 + 14, "middle"], left: [x0 - 6, (y0 + y1) / 2, "end"],
                    right: [x1 + 6, (y0 + y1) / 2, "start"] }[side[f.id]];
      const big = MAIN.includes(f.id);
      const t = labels.append("text").attr("class", `label map-label ${big ? "strong" : ""}`)
        .attr("x", pos[0]).attr("y", pos[1]).attr("text-anchor", pos[2]);
      t.append("tspan").attr("x", pos[0]).text(f.name);
      if (W > 520) {
        t.append("tspan").attr("x", pos[0]).attr("dy", "1.15em").attr("class", "small")
          .text(f.acres ? `${fmtInt(f.acres)} acres` : "no official perimeter");
      }
    }

    const apply = () => pix.classed("dimmed", (d) => focus && group(d.f) !== focus);
    const pick = (k) => () => { focus = focus === k ? null : k; drawLegend(); apply(); };
    function drawLegend() {
      legend(part(root, "legend"), [
        ...MAIN.map((k) => ({ label: NAME[k], color: fireColor(k), onClick: pick(k), pressed: focus === k })),
        { label: "Smaller fires", color: "var(--other)", onClick: pick("other"), pressed: focus === "other" },
        { label: "Not matched to a fire", color: "var(--unmatched)", onClick: pick("none"), pressed: focus === "none" },
        { label: "Final perimeter", kind: "outline" },
      ]);
    }
    apply();
    drawLegend();
  }

  render();
  return { resize: render };
}
