/* Shared helpers. Moved from the prototype's main.js.
   Times in the data are Pacific Standard Time written without a zone, so they are parsed
   and formatted as UTC: the clock values shown are PST whatever the viewer's time zone. */

const d3 = window.d3;

export const parseTime = d3.utcParse("%Y-%m-%dT%H:%M");
export const fmtDay = d3.utcFormat("%b %-d");
const ampm = (s) => s.replace("AM", "a.m.").replace("PM", "p.m.");
export const fmtClock = (t) => ampm(d3.utcFormat("%-I:%M %p")(t)).replace(":00 ", " ");
export const fmtWhen = (t) => `${fmtDay(t)}, ${fmtClock(t)}`;
export const fmtHour = (h) => `${h % 12 || 12} ${h < 12 ? "a.m." : "p.m."}`;
export const fmtInt = d3.format(",.0f");
export const MAIN = ["palisades", "eaton", "hughes"];
export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/* Maps v from [a, b] to [0, 1], clamped: used to cut a scroll progress into phases. */
export const phase = (v, a, b) => clamp((v - a) / (b - a));
export const ease = d3.easeCubicInOut;

export const fireColor = (id) => (MAIN.includes(id) ? `var(--${id})` : id === "none" ? "var(--unmatched)" : "var(--other)");
export const width = (el) => Math.max(280, Math.floor(el.getBoundingClientRect().width));
/* Reads a colour token as a hex/rgb string, for canvas drawing. */
export const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

/* ------------------------------------------------------------------ tooltip */

export const tooltip = (() => {
  const el = document.getElementById("tooltip");
  return {
    /* rows: [[label, value], ...]. extra: an optional DOM node (a small chart) shown under the rows. */
    show(event, title, rows = [], extra = null) {
      el.replaceChildren();
      const t = document.createElement("div");
      t.className = "t-title";
      t.textContent = title;
      el.append(t);
      for (const [k, v] of rows) {
        const r = document.createElement("div");
        r.className = "t-row";
        const a = document.createElement("span");
        a.textContent = k;
        const b = document.createElement("b");
        b.textContent = v;
        r.append(a, b);
        el.append(r);
      }
      if (extra) el.append(extra);
      el.hidden = false;
      const pad = 14;
      const { innerWidth: vw, innerHeight: vh } = window;
      const box = el.getBoundingClientRect();
      let x = event.clientX + pad;
      let y = event.clientY + pad;
      if (x + box.width > vw - 8) x = event.clientX - box.width - pad;
      if (y + box.height > vh - 8) y = event.clientY - box.height - pad;
      el.style.left = `${Math.max(8, x)}px`;
      el.style.top = `${Math.max(8, y)}px`;
    },
    hide() { el.hidden = true; },
  };
})();
window.addEventListener("scroll", tooltip.hide, { passive: true });

/* ------------------------------------------------------------------ svg and geo */

export function svgFor(el, w, h) {
  d3.select(el).selectAll("*").remove();
  return d3.select(el).append("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", w).attr("height", h);
}

/* Planar path: d3's spherical paths care about ring winding, shapely's output does not match it. */
export function planarPath(proj) {
  return d3.geoPath(d3.geoTransform({
    point(x, y) { const p = proj([x, y]); this.stream.point(p[0], p[1]); },
  }));
}

export function pixelPath(proj) {
  return (px) => `M${px.p.map((c) => proj(c).map((v) => v.toFixed(1)).join(",")).join("L")}Z`;
}

export function fitProjection(bounds, w, h, pad = 0) {
  const [[x0, y0], [x1, y1]] = bounds;
  return d3.geoMercator().fitExtent([[pad, pad], [w - pad, h - pad]],
    { type: "MultiPoint", coordinates: [[x0, y0], [x1, y1], [x0, y1], [x1, y0]] });
}

export function geomBounds(geometries) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const visit = (c) => {
    if (typeof c[0] === "number") {
      x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]);
      y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]);
    } else c.forEach(visit);
  };
  geometries.forEach(visit);
  return [[x0, y0], [x1, y1]];
}

/* ------------------------------------------------------------------ controls */

/* A group of buttons where exactly one is pressed. `box` is the .segmented element. */
export function segmented(box, initial, onChange) {
  const buttons = d3.select(box).selectAll("button");
  const set = (k) => buttons.attr("aria-pressed", function () { return String(this.dataset.k === k); });
  buttons.on("click", function () { set(this.dataset.k); onChange(this.dataset.k); });
  set(initial);
  return set;
}

export function legend(box, items) {
  const sel = d3.select(box);
  sel.selectAll("*").remove();
  for (const it of items) {
    const el = sel.append(it.onClick ? "button" : "span").attr("class", "item");
    if (it.onClick) el.attr("type", "button").attr("aria-pressed", String(!!it.pressed)).on("click", it.onClick);
    el.append("span").attr("class", `swatch ${it.kind || ""}`).style("background", it.color || null);
    el.append("span").text(it.label);
  }
}

export function hourTicks(axis) {
  // Hour labels, with the date under each midnight.
  axis.selectAll(".tick text").each(function (t) {
    const text = d3.select(this).text(null);
    text.append("tspan").attr("x", 0).attr("dy", "0.71em").text(fmtHour(t.getUTCHours()));
    if (t.getUTCHours() === 0) text.append("tspan").attr("x", 0).attr("dy", "1.2em").text(fmtDay(t));
  });
}

export function nightRects(g, spans, x, h) {
  const [r0, r1] = x.range();
  g.selectAll("rect.night").data(spans).join("rect").attr("class", "night")
    .attr("x", (d) => clamp(x(parseTime(d[0])), r0, r1))
    .attr("width", (d) => Math.max(0, clamp(x(parseTime(d[1])), r0, r1) - clamp(x(parseTime(d[0])), r0, r1)))
    .attr("y", 0).attr("height", h);
}

/* Finds the parts of a chart card by their data-part attribute. */
export const part = (root, name) => root.querySelector(`[data-part="${name}"]`);
