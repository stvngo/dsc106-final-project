/* The watcher: the Earth as GOES-18 sees it, zooming in to Los Angeles and the pixel grid.
   Scroll progress drives the camera. */
import { clamp, ease, fireColor, part, phase, pixelPath, planarPath, reducedMotion, width } from "../util.js";

const d3 = window.d3;
const SAT_LON = -137.2;                       // GOES-West sits over the equator at 137.2°W
const LA = [-118.56, 34.3];
const US = [-98.5, 39.0];                     // centre of the lower 48 states
const LAND_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json";

const CAPTIONS = {
  orbit: "The Earth from GOES-18’s position over the equator at 137.2°W.",
  scan: "The continental United States, scanned every 5 minutes. Outlined: the lower 48 states, the subject of the next chapter.",
  zoom: "Zooming in to the Los Angeles coast.",
  pixels: "Each tile is one GOES-18 pixel flagged as fire at least twice within two hours, January 7 to 31, 2025, at true size. Blue: Palisades. Orange: Eaton. Green: Hughes. Grey: six smaller fires.",
};

export function create(root, { data, states, context }) {
  const el = part(root, "chart");
  const caption = part(root, "caption");
  let world = null;
  let p = 0;
  let S = null;                               // svg selections and sizes

  d3.json(LAND_URL).then((topo) => {
    world = window.topojson.feature(topo, topo.objects.land);
    draw();
  }).catch(() => {});

  function build() {
    const W = width(el);
    const H = Math.round(Math.min(W * (W < 600 ? 1.15 : 0.86), window.innerHeight - (W < 600 ? 230 : 150)));
    d3.select(el).selectAll("*").remove();
    const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H).style("overflow", "hidden");
    S = {
      W, H,
      sphere: svg.append("path").style("fill", "var(--surface)").style("stroke", "var(--rule)"),
      grat: svg.append("path").style("fill", "none").style("stroke", "var(--line)").attr("stroke-width", 0.6),
      world: svg.append("path").attr("class", "land"),
      states: svg.append("path").style("fill", "none").style("stroke", "var(--accent)").attr("stroke-width", 1),
      la: svg.append("path").attr("class", "land"),
      relief: svg.append("g").attr("class", "basemap"),
      pixels: svg.append("g"),
      dot: svg.append("g").attr("class", "place"),
    };
    if (context) {
      for (const tone of ["dark", "light"]) S.relief.append("image").attr("class", `relief relief-${tone}`).attr("href", context.relief[tone]).attr("preserveAspectRatio", "none");
      S.roads = S.relief.append("path").attr("class", "road");
    }
    S.dot.append("circle").attr("r", 3.5).style("fill", "var(--ember)");
    S.dot.append("text").attr("class", "label strong").attr("x", 8).attr("dy", "0.35em").text("Los Angeles");
    S.pixels.selectAll("path").data(data.pixels).join("path").attr("class", "pixel").style("fill", (d) => fireColor(d.f));
    draw();
  }

  function draw() {
    if (!S) return;
    const { W, H } = S;
    const z = ease(phase(p, 0.3, 0.74));
    const r0 = Math.min(W, H) * 0.44;
    // Final scale: 1.5° of longitude across the width of the chart.
    const r1 = (W * 0.92) / ((1.5 * Math.PI) / 180 * Math.cos((LA[1] * Math.PI) / 180));
    const r = r0 * (r1 / r0) ** z;
    // First the globe turns from the satellite's view to centre the United States, at the same
    // size. Then it zooms in to Los Angeles. During the zoom the remaining turn shrinks as fast as
    // the scale grows (w ~ r0 / r), so Los Angeles stays near the middle instead of drifting off.
    const turn = ease(phase(p, 0.12, 0.28));
    const from = [SAT_LON + (US[0] - SAT_LON) * turn, US[1] * turn];
    const w = (1 - z) * (r0 / r);
    const centre = [LA[0] + (from[0] - LA[0]) * w, LA[1] + (from[1] - LA[1]) * w];
    const proj = d3.geoOrthographic().clipAngle(90).translate([W / 2, H / 2])
      .rotate([-centre[0], -centre[1]])
      .scale(r);
    const path = d3.geoPath(proj);

    const far = 1 - phase(z, 0.82, 0.97);     // globe layers fade as the detailed coast takes over
    S.sphere.attr("d", path({ type: "Sphere" }));
    S.grat.attr("d", far > 0 ? path(d3.geoGraticule10()) : null).style("opacity", far);
    S.world.attr("d", world && far > 0 ? path(world) : null).style("opacity", far);
    const st = phase(p, 0.14, 0.22) * (1 - phase(z, 0.5, 0.8));
    S.states.attr("d", states && st > 0 ? path(states) : null).style("opacity", st);

    const near = phase(z, 0.82, 0.97);
    S.la.attr("d", near > 0 ? planarPath(proj)(data.land) : null).style("opacity", near);
    // Relief and freeways appear once the view is close enough for them to mean something.
    S.relief.style("opacity", near).style("display", near > 0 ? null : "none");
    if (context && near > 0) {
      const [w, s, e, n] = context.relief.bounds;
      const [x0, y0] = proj([w, n]);
      const [x1, y1] = proj([e, s]);
      S.relief.selectAll("image").attr("x", x0).attr("y", y0).attr("width", x1 - x0).attr("height", y1 - y0);
      S.roads.attr("d", planarPath(proj)({ type: "MultiLineString", coordinates: context.roads }));
    }
    const px = phase(p, 0.78, 0.9);
    S.pixels.style("opacity", px).style("display", px > 0 ? null : "none");
    if (px > 0) S.pixels.selectAll("path").attr("d", pixelPath(proj));

    const c = proj(LA);
    S.dot.attr("transform", c ? `translate(${c[0]},${c[1]})` : null).style("opacity", c ? clamp(1 - phase(z, 0.55, 0.8)) : 0);
  }

  build();
  caption.textContent = CAPTIONS.orbit;
  return {
    resize: build,
    progress(v) {
      // With reduced motion the camera jumps between three fixed views instead of flying.
      p = reducedMotion() ? (v < 0.3 ? 0 : v < 0.76 ? 0.25 : 1) : v;
      draw();
    },
    step(name) { caption.textContent = CAPTIONS[name || "orbit"]; },
  };
}
