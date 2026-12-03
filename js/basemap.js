/* Background for every Los Angeles map: sea, land, shaded relief, freeways and the coast.
   The relief and freeways come from data/la_context.json (scripts/build_basemap.py) and are
   context only; when that file is missing the maps fall back to flat land. */
import { planarPath } from "./util.js";

export function laBase(svg, proj, W, H, data, context, { roads = true } = {}) {
  const path = planarPath(proj);
  const g = svg.append("g").attr("class", "basemap");
  g.append("rect").attr("width", W).attr("height", H).attr("class", "sea");
  g.append("path").datum(data.land).attr("class", "land").attr("d", path);
  if (context) {
    const [w, s, e, n] = context.relief.bounds;
    const [x0, y0] = proj([w, n]);
    const [x1, y1] = proj([e, s]);
    // One image per page tone: light on lit slopes for dark pages, dark on shaded slopes for light ones.
    for (const tone of ["dark", "light"]) {
      g.append("image").attr("class", `relief relief-${tone}`).attr("href", context.relief[tone])
        .attr("x", x0).attr("y", y0).attr("width", x1 - x0).attr("height", y1 - y0).attr("preserveAspectRatio", "none");
    }
    if (roads) g.append("path").attr("class", "road").attr("d", path({ type: "MultiLineString", coordinates: context.roads }));
  }
  g.append("path").datum(data.land).attr("class", "coast").attr("d", path);
  return g;
}
