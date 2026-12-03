/* The 24-hour axis: the page's recurring chart.
   mode "guess":   the reader draws the daily curve, then the summer profile is revealed.
   mode "compare": the summer profile against Palisades + Eaton, during or after the winds. */
import { clamp, fmtHour, legend, part, reducedMotion, segmented, svgFor, tooltip, width } from "../util.js";

const d3 = window.d3;
const NIGHT = [19, 20, 21, 22, 23, 0, 1, 2, 3, 4];       // 7 p.m. to 5 a.m., as in the text
const share = (arr) => d3.sum(NIGHT, (h) => arr[h] || 0) / (d3.sum(arr) || 1);

export function create(root, { data }) {
  const el = part(root, "chart");
  const H24 = data.hourOfDay;
  const mode = root.dataset.mode;
  const resultEl = document.querySelector(`[data-result-for="${root.id}"]`);
  const state = { guess: new Array(24).fill(null), revealed: mode === "compare", skipped: false, period: "winds", drawing: false, lastHour: null };

  function render(animate = false) {
    const W = width(el);
    const H = Math.round(Math.min(380, Math.max(250, W * 0.48)));
    const m = { top: 28, right: 12, bottom: 30, left: 44 };
    const iw = W - m.left - m.right;
    const ih = H - m.top - m.bottom;
    const g = svgFor(el, W, H).append("g").attr("transform", `translate(${m.left},${m.top})`);
    const xl = d3.scaleLinear().domain([0, 24]).range([0, iw]);
    const xb = d3.scaleBand().domain(d3.range(24)).range([0, iw]).padding(0.18);
    const cx = (h) => xb(h) + xb.bandwidth() / 2;
    const y = d3.scaleLinear().domain([0, 16]).range([ih, 0]);
    const dur = animate && !reducedMotion() ? 900 : 0;

    if (mode === "compare") {
      // January night in Los Angeles
      g.append("rect").attr("class", "night").attr("x", 0).attr("width", xl(H24.sunrise)).attr("height", ih);
      g.append("rect").attr("class", "night").attr("x", xl(H24.sunset)).attr("width", iw - xl(H24.sunset)).attr("height", ih);
    }
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(4).tickSize(-iw).tickFormat(""));
    g.append("g").attr("class", "axis y").call(d3.axisLeft(y).ticks(4).tickFormat((v) => `${v}%`));
    g.append("g").attr("class", "axis x").attr("transform", `translate(0,${ih})`)
      .call(d3.axisBottom(xb).tickValues(d3.range(0, 24, W < 520 ? 6 : 3)).tickFormat(fmtHour));
    g.append("text").attr("class", "label small").attr("x", 0).attr("y", -12).text("Share of the day’s fire power in each hour");

    if (state.revealed) {
      g.append("g").selectAll("rect").data(H24.summer).join("rect")
        .attr("x", (_, i) => xb(i)).attr("width", xb.bandwidth()).attr("rx", 2).style("fill", "var(--summer)")
        .attr("y", ih).attr("height", 0)
        .transition().duration(dur).delay((_, i) => (dur ? i * 18 : 0))
        .attr("y", (v) => y(v * 100)).attr("height", (v) => ih - y(v * 100));
      const su = d3.maxIndex(H24.summer);
      g.append("text").attr("class", "label strong halo").attr("x", cx(su)).attr("y", y(H24.summer[su] * 100) - 8)
        .attr("text-anchor", "middle").text(`Summer peak, ${fmtHour(su)}`)
        .style("opacity", 0).transition().delay(dur).duration(dur / 2).style("opacity", 1);
    }

    const line = d3.line().defined((v) => v != null).x((_, i) => cx(i)).y((v) => y(v)).curve(d3.curveMonotoneX);

    if (mode === "compare") {
      const la = H24[state.period].map((v) => v * 100);
      const pk = d3.maxIndex(la);
      g.append("path").attr("class", "la-line").datum(la).attr("d", line).style("fill", "none").style("stroke", "var(--la)").attr("stroke-width", 2.5);
      g.append("g").attr("class", "la-dots").selectAll("circle").data(la).join("circle")
        .attr("cx", (_, i) => cx(i)).attr("cy", (v) => y(v)).attr("r", 3).style("fill", "var(--la)").style("stroke", "var(--surface)").attr("stroke-width", 1);
      g.append("text").attr("class", "label strong halo la-peak").attr("x", cx(pk)).attr("y", y(la[pk]) - 10)
        .attr("text-anchor", pk > 20 ? "end" : "middle").text(`Los Angeles peak, ${fmtHour(pk)}`);
      part(root, "title").textContent = state.period === "winds"
        ? `While the wind blew, Los Angeles peaked at ${fmtHour(pk)}`
        : `After the wind eased, the peak moved back to ${fmtHour(pk)}`;
    }

    const guessPath = g.append("path").attr("class", `guess-line ${state.revealed ? "done" : ""}`).datum(state.guess).attr("d", line);
    const any = state.guess.some((v) => v != null);
    const prompt = g.append("text").attr("class", "prompt").attr("x", iw / 2).attr("y", ih / 2).attr("text-anchor", "middle")
      .text(mode === "guess" && !state.revealed && !any ? "Draw your guess here, left to right" : "");

    if (mode === "guess" && state.revealed && !state.skipped) {
      const gp = d3.maxIndex(state.guess);
      g.append("text").attr("class", "label halo").attr("x", cx(gp)).attr("y", Math.max(10, y(state.guess[gp]) - 8))
        .attr("text-anchor", gp > 20 ? "end" : gp < 3 ? "start" : "middle").style("fill", "var(--accent)").text("Your guess");
    }

    if (mode === "guess" && !state.revealed) {
      const put = (event) => {
        const [px, py] = d3.pointer(event, g.node());
        const h = clamp(Math.floor(xl.invert(px)), 0, 23);
        const v = clamp(y.invert(py), 0, 16);
        // Fill the hours skipped by a fast drag.
        const from = state.lastHour ?? h;
        const v0 = state.guess[from] ?? v;
        const step = Math.sign(h - from) || 1;
        for (let k = from; k !== h + step; k += step) {
          state.guess[k] = from === h ? v : v0 + ((v - v0) * (k - from)) / (h - from);
        }
        state.lastHour = h;
        guessPath.attr("d", line);
        prompt.text("");
      };
      g.append("rect").attr("class", "draw-surface").attr("width", iw).attr("height", ih)
        .on("pointerdown", function (event) { state.drawing = true; state.lastHour = null; this.setPointerCapture(event.pointerId); put(event); })
        .on("pointermove", (event) => { if (state.drawing) put(event); })
        .on("pointerup pointercancel", () => {
          state.drawing = false;
          const done = state.guess.filter((v) => v != null).length;
          if (done >= 21) reveal(false);
          else prompt.text("Keep going: draw all the way across the day").attr("y", 18);
        });
    } else {
      g.append("g").selectAll("rect").data(d3.range(24)).join("rect")
        .attr("class", "hit").attr("x", (h) => xl(h)).attr("width", xl(1)).attr("height", ih)
        .on("pointermove", (event, h) => {
          const rows = [["Summer fires, western US", `${(H24.summer[h] * 100).toFixed(1)}%`]];
          if (mode === "compare") rows.push([state.period === "winds" ? "Los Angeles, during the winds" : "Los Angeles, after the winds", `${(H24[state.period][h] * 100).toFixed(1)}%`]);
          else if (!state.skipped && state.guess[h] != null) rows.push(["Your guess", `${state.guess[h].toFixed(1)}%`]);
          tooltip.show(event, `${fmtHour(h)} to ${fmtHour((h + 1) % 24)}`, rows);
        })
        .on("pointerleave", tooltip.hide);
    }

    const items = [];
    if (state.revealed) items.push({ label: "Summer fires, western US", color: "var(--summer)" });
    if (mode === "compare") {
      items.push({ label: state.period === "winds" ? "Palisades + Eaton, Jan 7–9" : "Palisades + Eaton, Jan 9–12", color: "var(--la)", kind: "line" },
                 { label: "Night in Los Angeles in January", color: "var(--night)" });
    } else if (any && !state.skipped) items.push({ label: "Your guess", color: "var(--accent)", kind: "line" });
    legend(part(root, "legend"), items);
  }

  function reveal(skipped) {
    // Fill any hours the drawing missed from their nearest drawn neighbour.
    if (!skipped) {
      const known = d3.range(24).filter((h) => state.guess[h] != null);
      state.guess = state.guess.map((v, h) => v ?? state.guess[d3.least(known, (k) => Math.abs(k - h))]);
    }
    state.revealed = true;
    state.skipped = skipped;
    part(root, "show").hidden = true;
    part(root, "reset").hidden = false;
    part(root, "title").textContent = "Mid-afternoon. A wildfire burns hardest at 3 p.m.";
    const real = `In the data the peak is at <strong>${fmtHour(d3.maxIndex(H24.summer))}</strong> and only <strong>${Math.round(share(H24.summer) * 100)}%</strong> of the power comes out between 7 p.m. and 5 a.m.`;
    if (resultEl) {
      resultEl.innerHTML = skipped ? real
        : `You put the peak at <strong>${fmtHour(d3.maxIndex(state.guess))}</strong> and <strong>${Math.round(share(state.guess) * 100)}%</strong> of the power at night. ${real}`;
    }
    render(true);
  }

  function reset() {
    Object.assign(state, { guess: new Array(24).fill(null), revealed: false, skipped: false, lastHour: null });
    part(root, "show").hidden = false;
    part(root, "reset").hidden = true;
    part(root, "title").textContent = "When does a wildfire burn hardest?";
    if (resultEl) resultEl.textContent = "";
    render();
  }

  if (mode === "guess") {
    part(root, "show").addEventListener("click", () => reveal(true));
    part(root, "reset").addEventListener("click", reset);
  } else {
    segmented(part(root, "toggle"), state.period, (k) => { state.period = k; render(); });
  }
  render();
  return { resize: () => render() };
}
