/* Where and when the lower 48 states burned in 2025.
   Map: one dot per 0.2° cell, sized and coloured by the fire energy radiated there.
   Hovering a place shows its region's share of the year's energy in each month and in each
   hour of the day. Picking a month (buttons or Play) filters the map; it plays once on its own. */
import { clamp, fmtHour, part, reducedMotion, tooltip, width } from "../util.js";

const d3 = window.d3;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LEVELS = 32;
/* Regions as listed in the method notes. Every other state is Midwest and Northeast. */
const REGIONS = {
  West: ["Washington", "Oregon", "California", "Nevada", "Idaho", "Montana", "Wyoming", "Utah", "Colorado", "Arizona", "New Mexico"],
  Plains: ["North Dakota", "South Dakota", "Nebraska", "Kansas", "Oklahoma", "Texas"],
  Southeast: ["Arkansas", "Louisiana", "Mississippi", "Alabama", "Georgia", "Florida", "South Carolina", "North Carolina", "Tennessee", "Kentucky", "Virginia", "West Virginia"],
};
const regionOf = (state) => Object.keys(REGIONS).find((k) => REGIONS[k].includes(state)) || "Midwest and Northeast";

export function create(root, { us, states, sky }) {
  const elMap = part(root, "chart");
  const playBtn = part(root, "play");
  const size = us.meta.cellDeg;
  // Cells arrive as [lon, lat, month, TJ, month, TJ, ...].
  const cells = us.cells.map((c) => {
    const m = new Float32Array(12);
    for (let k = 2; k < c.length; k += 2) m[c[k]] = c[k + 1];
    return { lon: c[0] + size / 2, lat: c[1] + size / 2, m, total: d3.sum(m) };
  });
  const byMonth = d3.range(12).map((k) => d3.sum(us.regions, (r) => r.months[k]));
  const yearTJ = d3.sum(byMonth);
  const q = (arr) => d3.quantile(arr.filter((v) => v > 0).sort(d3.ascending), 0.995);
  const vmaxYear = q(cells.map((c) => c.total));
  const vmaxMonth = q(cells.flatMap((c) => [...c.m]));
  let month = "all";
  let shown = cells.map((c) => c.total / vmaxYear);       // what is drawn now, as a share of the scale's top
  let tween = null;
  let player = null;
  let S = null;

  part(root, "sub").textContent = `Fire radiative energy in each ${size}° cell, from GOES-East scans every 30 minutes over the lower 48 states, ${us.meta.year}. ` +
    `Pixels seen only once within two hours are dropped. Dot area and colour both grow with energy (colour on a square-root scale); one scale for the year view, another shared by all twelve months.`;

  const box = d3.select(part(root, "months"));
  const buttons = box.selectAll("button").data(["all", ...d3.range(12)]).join("button").attr("type", "button")
    .text((d) => (d === "all" ? "All year" : MONTHS[d]))
    .on("click", (_, d) => { stop(); clearTimeout(returnTimer); setMonth(d); });

  const target = () => cells.map((c) => (month === "all" ? c.total / vmaxYear : c.m[month] / vmaxMonth));
  const value = (c) => (month === "all" ? c.total : c.m[month]);

  function setMonth(k) {
    month = k;
    buttons.attr("aria-pressed", (b) => String(b === month));
    const top = d3.maxIndex(byMonth);
    if (month === "all") {
      part(root, "title").textContent = `${LONG[top]} was the biggest fire month of ${us.meta.year}, with ${Math.round(byMonth[top] / yearTJ * 100)}% of the year’s fire energy`;
    } else {
      const lead = d3.greatest(us.regions, (r) => r.months[month]);
      const pct = byMonth[month] / yearTJ * 100;
      part(root, "title").textContent = `${LONG[month]}: ${pct < 1 ? pct.toFixed(1) : Math.round(pct)}% of the year’s fire energy, most of it in the ${lead.name}`;
    }
    drawLegend();
    const to = target();
    tween?.stop();
    if (reducedMotion() || !S) { shown = to; drawFire(); return; }
    const from = shown.slice();
    tween = d3.timer((elapsed) => {
      const t = d3.easeCubicInOut(clamp(elapsed / 500));
      shown = from.map((v, i) => v + (to[i] - v) * t);
      drawFire();
      if (elapsed >= 500) tween.stop();
    });
  }

  function stop() {
    player?.stop();
    player = null;
    playBtn.setAttribute("aria-pressed", "false");
    playBtn.setAttribute("aria-label", "Play the year month by month");
  }
  function play(thenAll = false) {
    playBtn.setAttribute("aria-pressed", "true");
    playBtn.setAttribute("aria-label", "Pause");
    setMonth(month === "all" || month === 11 ? 0 : month + 1);
    player = d3.interval(() => {
      if (month === 11) {
        stop();
        // After playing on its own, the map settles back on the whole year.
        if (thenAll) returnTimer = setTimeout(() => { if (!player && month === 11) setMonth("all"); }, 1600);
        return;
      }
      setMonth(month + 1);
    }, reducedMotion() ? 1800 : 1100);
  }
  let returnTimer = null;
  // Plays once, on its own, the first time most of the map is on screen (not with reduced motion).
  if (!reducedMotion() && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !player && month === "all") { io.disconnect(); play(true); }
    }, { threshold: 0.55 });
    io.observe(elMap);
  }
  playBtn.addEventListener("click", () => { clearTimeout(returnTimer); return player ? stop() : play(); });

  function drawLegend() {
    const lg = d3.select(part(root, "legend"));
    lg.selectAll("*").remove();
    const item = lg.append("span").attr("class", "item");
    item.append("span").text("Less");
    item.append("span").attr("class", "swatch ramp").style("background", `linear-gradient(90deg, ${d3.range(0, 1.01, 0.1).map((t) => sky.heat(t)).join(",")})`);
    const top = month === "all" ? vmaxYear : vmaxMonth;
    item.append("span").text(`${top >= 10 ? Math.round(top) : top.toFixed(1)} TJ or more per cell`);
  }

  function drawFire() {
    if (!S) return;
    const { ctx, dpr, W, H, pts, rmax } = S;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const colors = d3.range(LEVELS + 1).map((k) => sky.heat(k / LEVELS));
    // Weak cells first, so the strongest sit on top.
    const order = d3.range(cells.length).filter((i) => shown[i] > 0.0005).sort((a, b) => shown[a] - shown[b]);
    for (const i of order) {
      const t = Math.sqrt(clamp(shown[i]));
      ctx.globalAlpha = 0.55 + 0.4 * t;
      ctx.fillStyle = colors[Math.round(t * LEVELS)];
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], 0.9 + (rmax - 0.9) * t, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function build() {
    // The map is as wide as the card, unless that would make it taller than the screen.
    elMap.style.width = "";
    const full = width(elMap);
    const H = Math.round(Math.min(full * 0.62, Math.max(300, window.innerHeight - 300)));
    const W = Math.min(full, Math.round(H / 0.62));
    const dpr = window.devicePixelRatio || 1;
    const proj = d3.geoAlbers().rotate([96, 0]).parallels([29.5, 45.5]).fitExtent([[4, 4], [W - 4, H - 4]], states);
    const path = d3.geoPath(proj);
    elMap.replaceChildren();
    Object.assign(elMap.style, { position: "relative", width: `${W}px`, marginInline: "auto" });
    const base = d3.select(elMap).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);
    base.append("path").datum(states).attr("d", path).attr("class", "land us-states");
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    Object.assign(canvas.style, { position: "absolute", inset: "0", height: `${H}px` });
    elMap.append(canvas);
    const over = d3.select(elMap).append("svg").attr("viewBox", `0 0 ${W} ${H}`).style("position", "absolute").style("inset", 0);
    const pts = cells.map((c) => proj([c.lon, c.lat]));
    const delaunay = d3.Delaunay.from(pts);
    const ring = over.append("circle").attr("r", 7).style("fill", "none").style("stroke", "var(--ink)").attr("stroke-width", 1.4).style("display", "none");

    const la = proj([-118.4, 34.1]);
    const mark = over.append("g").attr("class", "place").attr("transform", `translate(${la})`).attr("pointer-events", "none");
    mark.append("circle").attr("r", 9).style("fill", "none").style("stroke", "var(--ink)").attr("stroke-width", 1.2);
    mark.append("text").attr("class", "label strong halo").attr("x", -13).attr("dy", "0.35em").attr("text-anchor", "end").text(W < 520 ? "LA" : "Los Angeles");

    over.append("rect").attr("class", "hit").attr("width", W).attr("height", H)
      .on("pointermove", (event) => {
        const [px, py] = d3.pointer(event);
        // Nearest cell that has fire in the current view, within 14 px.
        let best = -1, bd = 14 * 14;
        let i = delaunay.find(px, py);
        const seen = new Set([i]);
        let ringCells = [i];
        for (let hop = 0; hop < 3; hop++) {
          const next = [];
          for (const j of ringCells) {
            const dd = (pts[j][0] - px) ** 2 + (pts[j][1] - py) ** 2;
            if (value(cells[j]) > 0.005 && dd < bd) { bd = dd; best = j; }
            for (const n of delaunay.neighbors(j)) if (!seen.has(n)) { seen.add(n); next.push(n); }
          }
          ringCells = next;
        }
        if (best < 0) { ring.style("display", "none"); tooltip.hide(); return; }
        const c = cells[best];
        const pk = d3.maxIndex(c.m);
        const st = states.features.find((f) => d3.geoContains(f, [c.lon, c.lat]));
        const region = st && us.regions.find((r) => r.name === regionOf(st.properties.name));
        ring.style("display", null).attr("cx", pts[best][0]).attr("cy", pts[best][1]);
        tooltip.show(event, `${st ? `${st.properties.name}, ` : ""}${c.lat.toFixed(1)}°N ${Math.abs(c.lon).toFixed(1)}°W`, [
          [month === "all" ? `Energy, ${us.meta.year}` : `Energy, ${LONG[month]}`, `${value(c).toFixed(1)} TJ`],
          ["Biggest month", `${LONG[pk]} (${c.m[pk].toFixed(1)} TJ)`],
        ], region ? regionChart(region) : null);
      })
      .on("pointerleave", () => { ring.style("display", "none"); tooltip.hide(); });

    S = { W, H, dpr, pts, ctx: canvas.getContext("2d"), rmax: clamp(W / 130, 3, 7) };
    drawFire();
  }

  /* A region's year and day, drawn small for the tooltip: share of its energy in each month
     (the month on show is highlighted) and in each hour of the day, local solar time. */
  function regionChart(r) {
    const W = 248, H = 92, gap = 14, h = 50;
    const mW = 92, hW = W - mW - gap;
    const xm = d3.scaleBand().domain(d3.range(12)).range([0, mW]).padding(0.15);
    const xh = d3.scaleBand().domain(d3.range(24)).range([mW + gap, W]).padding(0.15);
    const ms = r.months.map((v) => v / (d3.sum(r.months) || 1));
    const ym = d3.scaleLinear().domain([0, d3.max(ms) || 1]).range([0, h]);
    const yh = d3.scaleLinear().domain([0, d3.max(r.hours) || 1]).range([0, h]);
    const pk = d3.maxIndex(r.hours);
    const box = document.createElement("div");
    box.className = "t-chart";
    const svg = d3.select(box).append("svg").attr("width", W).attr("height", H).attr("viewBox", `0 0 ${W} ${H}`);
    svg.append("text").attr("x", 0).attr("y", 10).text(`${r.name}: by month`);
    svg.append("text").attr("x", mW + gap).attr("y", 10).text(`by hour, peak ${fmtHour(pk)}`);
    const g = svg.append("g").attr("transform", "translate(0,16)");
    g.selectAll("rect.m").data(ms).join("rect").attr("class", "m").attr("x", (_, k) => xm(k)).attr("width", xm.bandwidth())
      .attr("y", (v) => h - ym(v)).attr("height", (v) => Math.max(0.5, ym(v)))
      .style("fill", (_, k) => (month === k ? "var(--accent)" : "var(--summer)"));
    g.selectAll("rect.h").data(r.hours).join("rect").attr("class", "h").attr("x", (_, k) => xh(k)).attr("width", xh.bandwidth())
      .attr("y", (v) => h - yh(v)).attr("height", (v) => Math.max(0.5, yh(v)))
      .style("fill", (_, k) => (k === pk ? "var(--ink)" : "var(--summer)"));
    const lab = (x, text, anchor = "start") => g.append("text").attr("x", x).attr("y", h + 12).attr("text-anchor", anchor).text(text);
    lab(xm(0), "Jan"); lab(xm(11) + xm.bandwidth(), "Dec", "end");
    lab(xh(0), "12 a.m."); lab(xh(12) + xh.bandwidth() / 2, "noon", "middle"); lab(xh(23) + xh.bandwidth(), "11 p.m.", "end");
    return box;
  }

  sky.onChange(() => { drawLegend(); drawFire(); });
  build();
  setMonth("all");
  return { resize: build };
}
