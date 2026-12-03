/* Total radiated energy per fire, or per burned acre. Bars move to their new order on toggle. */
import { MAIN, fireColor, fmtInt, part, reducedMotion, segmented, svgFor, tooltip, width } from "../util.js";

const d3 = window.d3;

const TEXT = {
  energyTJ: ["Palisades released more radiated energy than every other fire combined",
             "Total fire radiative energy in terajoules: hourly average power added up over each fire's life. Seven fires with an official burned area."],
  mjPerAcre: ["Per acre burned, Palisades gave off about twice as much as Eaton",
              "Fire radiative energy divided by final burned area, megajoules per acre. The four small fires cover only one to five pixels, so their values are rough."],
};

export function create(root, { data }) {
  const el = part(root, "chart");
  let key = "energyTJ";
  let g, x, y, bh, iw, ih, W;
  const rows = data.fires.filter((f) => f.acres);
  const fmt = (v) => (v < 10 ? v.toFixed(1) : fmtInt(v));
  const m = { top: 8, right: 76, bottom: 30, left: 84 };
  const rowH = 34;

  // Bars with a rounded data end and a square baseline end.
  const bar = (d) => {
    const w = Math.max(1, x(d[key]));
    const r = Math.min(4, w / 2, bh / 2);
    return `M0,0H${w - r}Q${w},0 ${w},${r}V${bh - r}Q${w},${bh} ${w - r},${bh}H0Z`;
  };

  function build() {
    W = width(el);
    iw = W - m.left - m.right;
    ih = rows.length * rowH;
    g = svgFor(el, W, m.top + m.bottom + ih).append("g").attr("transform", `translate(${m.left},${m.top})`);
    g.append("g").attr("class", "grid");
    g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`);
    const row = g.selectAll("g.row").data(rows, (d) => d.id).join("g").attr("class", "row");
    row.append("path").attr("class", "bar").style("fill", (d) => fireColor(d.id))
      .on("pointermove", (event, d) => tooltip.show(event, d.name, [
        ["Total energy", `${fmt(d.energyTJ)} TJ`], ["Per burned acre", `${fmtInt(d.mjPerAcre)} MJ`], ["Final size", `${fmtInt(d.acres)} acres`],
      ]))
      .on("pointerleave", tooltip.hide);
    row.append("text").attr("class", "label value").attr("dy", "0.35em");
    row.append("text").attr("class", (d) => `label name ${MAIN.includes(d.id) ? "strong" : ""}`).attr("x", -8).attr("dy", "0.35em").attr("text-anchor", "end").text((d) => d.name);
    update(false);
  }

  function update(animate) {
    part(root, "title").textContent = TEXT[key][0];
    part(root, "sub").textContent = TEXT[key][1];
    const order = rows.slice().sort((a, b) => b[key] - a[key]).map((d) => d.id);
    x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d[key])]).range([0, iw]).nice();
    y = d3.scaleBand().domain(order).range([0, ih]).padding(0.32);
    bh = Math.min(24, y.bandwidth());
    const t = d3.transition().duration(animate && !reducedMotion() ? 700 : 0);
    g.select(".grid").call(d3.axisBottom(x).ticks(W < 480 ? 3 : 6).tickSize(ih).tickFormat(""));
    g.select(".axis.x").transition(t).call(d3.axisBottom(x).ticks(W < 480 ? 3 : 5).tickFormat(d3.format(",")));
    const row = g.selectAll("g.row");
    row.transition(t).attr("transform", (d) => `translate(0,${y(d.id) + (y.bandwidth() - bh) / 2})`);
    row.select(".bar").transition(t).attr("d", bar);
    row.select(".value").attr("y", bh / 2).text((d) => `${fmt(d[key])} ${key === "energyTJ" ? "TJ" : "MJ"}`)
      .transition(t).attr("x", (d) => Math.max(1, x(d[key])) + 6);
    row.select(".name").attr("y", bh / 2);
  }

  segmented(part(root, "toggle"), key, (k) => { key = k; update(true); });
  build();
  return { resize: build };
}
