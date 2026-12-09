/* Where the lower 48 states burned in 2025, played by scrolling.
   Map: one dot per 0.1° cell, sized and coloured by the fire energy radiated there in the 7 days up
   to the date shown, so the year moves a day at a time rather than jumping month to month.
   The date follows the text cards: each card names a day (data-date), and between two cards the
   date moves evenly with the scroll. The last card (data-date="year") settles the map on the whole year.
   Under the map, a strip of the country's fire energy through the year marks the week on show.
   Hovering a place shows its region's share of the year's energy in each month and each hour of the day. */
import { clamp, fmtHour, part, tooltip, width } from "../util.js";

const d3 = window.d3;
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const LEVELS = 32;
const WINDOW = 7;            // days in the moving window
const VH_PER_DAY = 1.5;      // scroll distance per day between two cards, in % of the screen height
const MIN_GAP_VH = 60;       // but never less than this between two cards
const YEAR_STEP = 30;        // how far past December 31 the "whole year" card sits, in days of scroll
/* Regions as listed in the method notes. Every other state is Midwest and Northeast. */
const REGIONS = {
  West: ["Washington", "Oregon", "California", "Nevada", "Idaho", "Montana", "Wyoming", "Utah", "Colorado", "Arizona", "New Mexico"],
  Plains: ["North Dakota", "South Dakota", "Nebraska", "Kansas", "Oklahoma", "Texas"],
  Southeast: ["Arkansas", "Louisiana", "Mississippi", "Alabama", "Georgia", "Florida", "South Carolina", "North Carolina", "Tennessee", "Kentucky", "Virginia", "West Virginia"],
};
const regionOf = (state) => Object.keys(REGIONS).find((k) => REGIONS[k].includes(state)) || "Midwest and Northeast";

export function create(root, { us, usDays, states, sky }) {
  const elMap = part(root, "chart");
  const elStrip = part(root, "strip");
  const scrolly = root.closest(".scrolly");
  const size = usDays.meta.cellDeg;
  const N = usDays.meta.days;
  const day0 = new Date(`${usDays.meta.firstDay}T00:00Z`);
  const dateOf = (k) => new Date(+day0 + k * 864e5);
  const fmtDate = d3.utcFormat("%B %-d");
  const fmtShort = d3.utcFormat("%b %-d");
  const monthOfDay = d3.range(N).map((k) => dateOf(k).getUTCMonth());

  // Cells arrive as [lon, lat, day, TJ, day, TJ, ...]. Running totals make any window a subtraction.
  const cells = usDays.cells.map((c) => {
    const n = (c.length - 2) / 2;
    const days = new Int16Array(n);
    const cum = new Float32Array(n);
    const m = new Float32Array(12);
    let run = 0;
    for (let k = 0; k < n; k++) {
      days[k] = c[2 + 2 * k];
      run += c[3 + 2 * k];
      cum[k] = run;
      m[monthOfDay[days[k]]] += c[3 + 2 * k];
    }
    return { lon: c[0] + size / 2, lat: c[1] + size / 2, days, cum, m, total: run };
  });
  /* Energy of a cell from January 1 to the end of day d. */
  const upTo = (c, d) => {
    let lo = 0, hi = c.days.length - 1, at = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (c.days[mid] <= d) { at = mid; lo = mid + 1; } else hi = mid - 1; }
    return at < 0 ? 0 : c.cum[at];
  };
  const week = (c, d) => upTo(c, d) - upTo(c, d - WINDOW);

  const q = (arr) => d3.quantile(arr.filter((v) => v > 0).sort(d3.ascending), 0.995);
  const vmaxYear = q(cells.map((c) => c.total));
  // The weekly scale is set on non-overlapping weeks, so no fire is counted twice.
  const vmaxWeek = q(cells.flatMap((c) => d3.range(WINDOW - 1, N, WINDOW).map((d) => week(c, d))));
  const rolling = (series) => series.map((_, d) => d3.sum(series.slice(Math.max(0, d - WINDOW + 1), d + 1)));
  const nationWeek = rolling(usDays.dayTJ);
  const regionWeek = usDays.regions.map((r) => ({ name: r.name, week: rolling(r.dayTJ) }));
  const yearTJ = d3.sum(usDays.dayTJ);

  // The view: a position s along the year (in days; past N - 1 it blends into the whole year).
  let s = 0;
  let shown = new Float32Array(cells.length);
  let S = null;
  let legendMode = null;

  part(root, "sub").textContent = `Fire energy across the lower 48 states, ${usDays.meta.year}, in the 7 days up to the date shown. Bigger, brighter dots mean more energy.`;

  /* ---------------------------------------------------------------- the cards set the pace */
  const cards = [...scrolly.querySelectorAll(".step[data-date]")];
  const anchor = (card) => (card.dataset.date === "year" ? N - 1 + YEAR_STEP : Math.round((new Date(`${card.dataset.date}T00:00Z`) - day0) / 864e5));
  const anchors = cards.map(anchor);
  // Space the cards so that the date moves at an even pace between them.
  cards.forEach((card, i) => {
    if (i === 0) return;
    card.style.marginTop = `${Math.max(MIN_GAP_VH, (anchors[i] - anchors[i - 1]) * VH_PER_DAY)}vh`;
  });

  /* Where the year is, from where the cards are: the card whose middle has reached the middle of the
     screen sets the date, and between two cards the date moves with the scroll. */
  function fromCards() {
    const mid = window.innerHeight / 2;
    const ys = cards.map((c) => { const r = c.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
    if (ys[0] >= mid) return anchors[0];
    for (let i = 0; i < ys.length - 1; i++) {
      if (ys[i + 1] >= mid) return anchors[i] + (anchors[i + 1] - anchors[i]) * clamp((ys[i] - mid) / (ys[i] - ys[i + 1]));
    }
    return anchors[anchors.length - 1];
  }

  /* ---------------------------------------------------------------- drawing */
  function update() {
    const day = Math.min(s, N - 1);
    const mix = clamp((s - (N - 1)) / YEAR_STEP);         // 0: the moving week, 1: the whole year
    const d0 = Math.floor(day), f = day - d0, d1 = Math.min(N - 1, d0 + 1);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const w = mix < 1 ? (week(c, d0) * (1 - f) + week(c, d1) * f) / vmaxWeek : 0;
      shown[i] = w * (1 - mix) + (c.total / vmaxYear) * mix;
    }
    const mode = mix < 0.5 ? "week" : "year";
    if (mode !== legendMode) { legendMode = mode; drawLegend(); }
    drawFire();
    drawDate(Math.round(day), mix);
  }

  function drawLegend() {
    const lg = d3.select(part(root, "legend"));
    lg.selectAll("*").remove();
    const item = lg.append("span").attr("class", "item");
    item.append("span").text("Less");
    item.append("span").attr("class", "swatch ramp").style("background", `linear-gradient(90deg, ${d3.range(0, 1.01, 0.1).map((t) => sky.heat(t)).join(",")})`);
    const top = legendMode === "year" ? vmaxYear : vmaxWeek;
    item.append("span").text(`${top >= 10 ? Math.round(top) : top.toFixed(1)} TJ or more per square ${legendMode === "year" ? "in the year" : "in 7 days"}`);
  }

  function drawFire() {
    if (!S) return;
    const { ctx, dpr, W, H, pts, rmax } = S;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const colors = d3.range(LEVELS + 1).map((k) => sky.heat(k / LEVELS));
    // Faint cells are left out so the map does not flicker; weak cells first, so the strongest sit on top.
    const order = [];
    for (let i = 0; i < cells.length; i++) if (shown[i] > 0.004) order.push(i);
    order.sort((a, b) => shown[a] - shown[b]);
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

  /* The date on the map, the week's leading region, and the strip's marker. */
  function drawDate(d, mix) {
    if (!S) return;
    const { date, note, strip } = S;
    const year = mix >= 0.5;
    const label = year ? `All of ${usDays.meta.year}` : fmtDate(dateOf(d));
    if (date.textContent !== label) date.textContent = label;
    let text;
    if (year) {
      text = `${Math.round(yearTJ).toLocaleString("en-US")} TJ of fire energy`;
    } else {
      const total = nationWeek[d];
      const lead = d3.greatest(regionWeek, (r) => r.week[d]);
      const share = total > 0 ? lead.week[d] / total : 0;
      text = total < 1 ? "A quiet week" : `${fmtShort(dateOf(Math.max(0, d - WINDOW + 1)))}–${fmtShort(dateOf(d))} · ${Math.round(share * 100)}% in the ${lead.name}`;
    }
    if (note.textContent !== text) note.textContent = text;
    const { x } = strip;
    strip.win.attr("x", year ? 0 : x(Math.max(0, d - WINDOW + 1))).attr("width", year ? x(N) : x(d + 1) - x(Math.max(0, d - WINDOW + 1)))
      .style("opacity", year ? 0.12 : null);
    strip.head.attr("x1", x(d + 1)).attr("x2", x(d + 1)).style("opacity", 1 - mix);
    strip.dim.attr("width", year ? 0 : Math.max(0, x(N) - x(d + 1))).attr("x", x(d + 1));
  }

  function build() {
    // The map is as wide as the card, unless that would make it taller than the screen allows.
    elMap.style.width = "";
    const full = width(elMap);
    const H = Math.round(Math.min(full * 0.62, Math.max(260, window.innerHeight - 330)));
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

    // The date sits over the Pacific, in the map's empty lower-left corner.
    const stamp = document.createElement("div");
    stamp.className = "usmap-date";
    const date = document.createElement("span");
    date.className = "usmap-date-day";
    const note = document.createElement("span");
    note.className = "usmap-date-note";
    stamp.append(date, note);
    elMap.append(stamp);

    over.append("rect").attr("class", "hit").attr("width", W).attr("height", H)
      .on("pointermove", (event) => {
        const [px, py] = d3.pointer(event);
        // Nearest cell that has fire on show, within 14 px.
        let best = -1, bd = 14 * 14;
        let i = delaunay.find(px, py);
        const seen = new Set([i]);
        let ringCells = [i];
        for (let hop = 0; hop < 3; hop++) {
          const next = [];
          for (const j of ringCells) {
            const dd = (pts[j][0] - px) ** 2 + (pts[j][1] - py) ** 2;
            if (shown[j] > 0.004 && dd < bd) { bd = dd; best = j; }
            for (const n of delaunay.neighbors(j)) if (!seen.has(n)) { seen.add(n); next.push(n); }
          }
          ringCells = next;
        }
        if (best < 0) { ring.style("display", "none"); tooltip.hide(); return; }
        const c = cells[best];
        const pk = d3.maxIndex(c.m);
        const day = Math.round(Math.min(s, N - 1));
        const year = s > N - 1 + YEAR_STEP / 2;
        const st = states.features.find((f) => d3.geoContains(f, [c.lon, c.lat]));
        const region = st && us.regions.find((r) => r.name === regionOf(st.properties.name));
        ring.style("display", null).attr("cx", pts[best][0]).attr("cy", pts[best][1]);
        tooltip.show(event, `${st ? `${st.properties.name}, ` : ""}${c.lat.toFixed(1)}°N ${Math.abs(c.lon).toFixed(1)}°W`, [
          year ? [`Energy, ${usDays.meta.year}`, `${c.total.toFixed(1)} TJ`] : [`Energy, 7 days to ${fmtShort(dateOf(day))}`, `${week(c, day).toFixed(1)} TJ`],
          ["Biggest month", `${LONG[pk]} (${c.m[pk].toFixed(1)} TJ)`],
        ], region ? regionChart(region, year ? null : monthOfDay[day]) : null);
      })
      .on("pointerleave", () => { ring.style("display", "none"); tooltip.hide(); });

    // Strip: the country's fire energy in each 7-day window through the year.
    elStrip.replaceChildren();
    const sw = W, sh = 54, sm = { top: 4, bottom: 16 };
    const x = d3.scaleLinear().domain([0, N]).range([0, sw]);
    const y = d3.scaleLinear().domain([0, d3.max(nationWeek)]).range([sh - sm.bottom, sm.top]);
    const svg = d3.select(elStrip).style("width", `${W}px`).append("svg").attr("viewBox", `0 0 ${sw} ${sh}`).attr("width", sw).attr("height", sh);
    const win = svg.append("rect").attr("class", "strip-window").attr("y", 0).attr("height", sh - sm.bottom);
    svg.append("path").attr("class", "strip-area").datum(nationWeek)
      .attr("d", d3.area().x((_, d) => x(d + 0.5)).y0(sh - sm.bottom).y1((v) => y(v)).curve(d3.curveMonotoneX));
    const dim = svg.append("rect").attr("class", "strip-dim").attr("y", 0).attr("height", sh - sm.bottom);
    const head = svg.append("line").attr("class", "strip-head").attr("y1", 0).attr("y2", sh - sm.bottom);
    const months = d3.range(12).map((k) => Math.round((Date.UTC(usDays.meta.year, k, 1) - day0) / 864e5));
    svg.append("g").selectAll("text").data(months).join("text").attr("class", "label small")
      .attr("x", (d) => x(d) + 2).attr("y", sh - 3).text((d, k) => (W < 520 ? LONG[k][0] : LONG[k].slice(0, 3)));
    svg.append("g").selectAll("line").data(months.slice(1)).join("line").attr("class", "strip-tick")
      .attr("x1", (d) => x(d)).attr("x2", (d) => x(d)).attr("y1", sh - sm.bottom).attr("y2", sh - sm.bottom + 4);

    S = { W, H, dpr, pts, ctx: canvas.getContext("2d"), rmax: clamp(W / 130, 3, 7), date, note, strip: { x, win, head, dim } };
    update();
  }

  /* A region's year and day, drawn small for the tooltip: share of its energy in each month
     (the month on show is highlighted) and in each hour of the day, local solar time. */
  function regionChart(r, month) {
    const W = 248, H = 92, gap = 14, h = 50;
    const mW = 92;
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
  return {
    resize: build,
    progress() {
      const next = fromCards();
      if (next === s) return;
      s = next;
      update();
    },
  };
}
