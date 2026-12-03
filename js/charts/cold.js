/* Cold open: the Los Angeles coast at 11 p.m. on January 7, with the pixels burning in that half hour. */
import { MIN, fitProjection, parseTime, part, pixelPath } from "../util.js";

import { laBase } from "../basemap.js";

const d3 = window.d3;
const AT = "2025-01-07T23:00";

export function create(root, { data, context, sky }) {
  const el = part(root, "chart");

  function render() {
    const W = Math.max(320, el.clientWidth);
    const H = Math.max(320, el.clientHeight);
    // The fires sit in the lower part of the screen, under the opening lines of text.
    const [lon0, lon1] = W > H ? [-119.3, -117.6] : [-118.82, -117.94];
    const span = (lon1 - lon0) * Math.cos((34.1 * Math.PI) / 180) * (H / W);     // degrees of latitude on screen
    const proj = fitProjection([[lon0, 34.12 - 0.3 * span], [lon1, 34.12 + 0.7 * span]], W, H);
    d3.select(el).selectAll("*").remove();
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMidYMid slice");
    svg.append("defs").append("filter").attr("id", "cold-blur").attr("x", "-50%").attr("y", "-50%").attr("width", "200%").attr("height", "200%")
      .append("feGaussianBlur").attr("stdDeviation", Math.max(8, W / 110));
    laBase(svg, proj, W, H, data, context).style("opacity", 0.7);

    const burning = [];
    for (const fire of ["palisades", "eaton"]) {
      const G = data.growth[fire];
      const k = Math.round((parseTime(AT) - parseTime(G.start)) / (G.stepMin * MIN));
      for (const [i, mw] of G.frames[k] || []) burning.push({ ...data.pixels[i], mw });
    }
    const level = d3.scaleSqrt().domain([0, d3.max(burning, (d) => d.mw)]).range([0.15, 1]);
    const px = pixelPath(proj);
    const layer = (cls) => svg.append("g").attr("class", cls).selectAll("path").data(burning).join("path")
      .attr("d", px).style("fill", (d) => sky.heat(level(d.mw)));
    layer("cold-glow").attr("filter", "url(#cold-blur)").style("opacity", (d) => 0.3 + 0.7 * level(d.mw));
    layer("cold-core").style("stroke", "rgb(0 0 0 / 0.5)").attr("stroke-width", 0.8);

    // Caption under the lower of the two fires.
    const pts = burning.flatMap((d) => d.p.map(proj));
    const low = d3.max(pts, (c) => c[1]);
    const mid = d3.mean(pts.filter((c) => c[1] > low - H * 0.08), (c) => c[0]);
    svg.append("text").attr("class", "label small mono map-label").attr("x", Math.min(W - 16, Math.max(16, mid))).attr("y", low + 26)
      .attr("text-anchor", mid > W - 180 ? "end" : mid < 180 ? "start" : "middle")
      .text(W < 640 ? "GOES-18 fire pixels, 11 to 11:30 p.m." : "GOES-18 fire pixels, 11:00 to 11:30 p.m., brighter with more power");
  }

  render();
  // The map recedes as the title scrolls up over it.
  const title = document.querySelector(".title-block");
  const fade = () => {
    const top = title.getBoundingClientRect().top / window.innerHeight;
    root.style.opacity = Math.max(0.28, Math.min(1, top * 1.4 - 0.1));
  };
  window.addEventListener("scroll", fade, { passive: true });
  fade();
  return { resize: render };
}
