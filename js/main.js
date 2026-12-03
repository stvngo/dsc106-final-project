/* Fire After Dark. Loads the data, builds every chart, then hands over to the scroll engine.
   data/la_fires.json        the Los Angeles fires (scripts/build_web_data.py)
   data/us_year.json         lower 48 states, 2025 (scripts/build_context_data.py)
   data/fire_library.json    ten well-known fires (scripts/build_context_data.py) */

import { FACTS } from "./facts.js";
import { initScroll, relayout } from "./scroll.js";
import { sky } from "./sky.js";
import { fmtInt, fmtWhen, parseTime } from "./util.js";
import * as cold from "./charts/cold.js";
import * as day1 from "./charts/day1.js";
import * as detection from "./charts/detection.js";
import * as energy from "./charts/energy.js";
import * as first48 from "./charts/first48.js";
import * as gigawatt from "./charts/gigawatt.js";
import * as globe from "./charts/globe.js";
import * as growth from "./charts/growth.js";
import * as burst from "./charts/burst.js";
import * as heartbeats from "./charts/heartbeats.js";
import * as homes from "./charts/homes.js";
import * as hours from "./charts/hours.js";
import * as night from "./charts/night.js";
import * as overview from "./charts/overview.js";
import * as pixel from "./charts/pixel.js";
import * as swap from "./charts/swap.js";
import * as usmap from "./charts/usmap.js";
import * as yearclock from "./charts/yearclock.js";

const d3 = window.d3;
const CHARTS = { burst, cold, day1, detection, energy, first48, gigawatt, globe, growth, heartbeats, homes, hours, night, overview, pixel, swap, usmap, yearclock };
/* Which extra data file a chart needs, if any. */
const NEEDS = { yearclock: "us", usmap: "us", heartbeats: "library", burst: "library" };

const registry = new Map();

function build(ctx, only) {
  for (const root of document.querySelectorAll("[data-chart]")) {
    const name = root.dataset.chart;
    if (registry.has(root) || (NEEDS[name] || null) !== only) continue;
    try {
      registry.set(root, CHARTS[name].create(root, ctx) || {});
    } catch (err) {
      console.error(`chart "${name}" failed`, err);
      registry.set(root, {});
    }
  }
}

function writeFacts(data) {
  const values = {
    "palisades.destroyed": fmtInt(FACTS.palisades.destroyed),
    perPixel: fmtInt(FACTS.palisades.destroyed / data.fires.find((f) => f.id === "palisades").pixels),
    gusts: FACTS.gusts.text,
  };
  for (const el of document.querySelectorAll("[data-fact]")) el.textContent = values[el.dataset.fact] ?? "";
  const list = document.getElementById("fact-sources");
  const rows = [
    [`Buildings destroyed and deaths, Palisades (${fmtInt(FACTS.palisades.destroyed)}; ${FACTS.palisades.deaths})`, FACTS.palisades],
    [`Buildings destroyed and deaths, Eaton (${fmtInt(FACTS.eaton.destroyed)}; ${FACTS.eaton.deaths})`, FACTS.eaton],
    [`Wind gusts of ${FACTS.gusts.text}`, FACTS.gusts],
    ["Eight dry months", FACTS.dry],
    ["One gigawatt as one reactor", FACTS.reactor],
  ];
  for (const [what, f] of rows) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = f.url;
    a.textContent = f.source;
    li.append(`${what}: `, a, ".");
    list.append(li);
  }

  const M = data.meta;
  document.getElementById("data-summary").textContent =
    `Los Angeles: ${M.satellite} ${M.product}, every scan from ${fmtWhen(parseTime(M.start))} to ${fmtWhen(parseTime(M.end))} ` +
    `(${fmtInt(M.scans)} scans) over 119.3°W to 117.6°W, 33.8°N to 34.8°N. ${fmtInt(M.rawPixels)} fire pixels, ` +
    `${fmtInt(M.keptPixels)} after dropping pixels that fired only once in two hours. Each pixel is about ` +
    `${M.pixelKm[0]} by ${M.pixelKm[1]} km here.`;
  for (const el of document.querySelectorAll('[data-part="nopower"]')) el.textContent = `${Math.round(M.noPowerShare * 100)}%`;
}

/* Method notes for the two optional data files, written from their own metadata. */
function writeContextNotes(us, library) {
  const note = (id, html) => { const el = document.getElementById(id); el.innerHTML = html; el.hidden = false; };
  if (us) {
    const m = us.meta;
    note("west-note", `<strong>Lower 48 states, ${m.year}</strong>: GOES-East (GOES-16 until April 7, GOES-19 after), one scan every ${m.everyMin} minutes ` +
      `(${fmtInt(m.scans)} scans). ${fmtInt(m.missingHours)} hours have no scan in the archive and are left blank. ${fmtInt(m.rawPixels)} fire pixels fall inside a state; ` +
      `${fmtInt(m.keptPixels)} remain after dropping pixels seen only once within two hours, which removes many short burns. Each pixel is counted at its own local solar time ` +
      `(4 minutes per degree of longitude), so 3 p.m. means the same sun in Georgia and in Oregon. The satellite cannot tell a wildfire from a planned burn: both are fire here. ` +
      `West: WA, OR, CA, NV, ID, MT, WY, UT, CO, AZ, NM. Plains: ND, SD, NE, KS, OK, TX. Southeast: AR, LA, MS, AL, GA, FL, SC, NC, TN, KY, VA, WV. Every other state is Midwest and Northeast.`);
  }
  if (library) {
    const names = library.fires.filter((f) => f.year !== 2025).map((f) => `${f.name} (${f.year})`).join(", ");
    note("library-note", `<strong>Fire library</strong>: every 5-minute scan for ${library.windowHours} hours from local midnight, inside a box drawn around each fire: ${names}. ` +
      `GOES-16 before 2023, GOES-18 after. Every fire pixel in the box counts toward the fire. Wind-driven fires start on the day they ignited; summer fires use four days from their main run. ` +
      `The fires, their windows and the “summer” and “wind-driven” labels were chosen from published accounts before we looked at the curves, and none was dropped afterwards.`);
  }
}

/* Sections fade up the first time they come into view. */
function revealOnEnter() {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -12% 0px" });
  document.querySelectorAll(".feature, .chapter-head, .takeaways > article").forEach((el) => io.observe(el));
}

/* Loads an optional data file. If it is missing, the parts of the page that need it are removed. */
async function optional(url, need) {
  try {
    return await d3.json(url);
  } catch {
    document.querySelectorAll(`[data-needs="${need}"]`).forEach((el) => el.remove());
    return null;
  }
}

async function init() {
  let data;
  try {
    data = await d3.json("data/la_fires.json");
  } catch {
    const p = document.createElement("p");
    p.className = "load-error";
    p.textContent = "Could not load data/la_fires.json. Open this page through a web server (for example python3 -m http.server), not as a file.";
    document.querySelector("main").prepend(p);
    return;
  }
  const NAME = Object.fromEntries(data.fires.map((f) => [f.id, f.name]));
  const [states, context, us, library] = await Promise.all([
    d3.json("data/states.geojson").catch(() => null),
    d3.json("data/la_context.json").catch(() => null),
    optional("data/us_year.json", "us"),
    optional("data/fire_library.json", "library"),
  ]);
  const ctx = { data, NAME, facts: FACTS, sky, states, context, us, library };

  writeFacts(data);
  writeContextNotes(us, library);
  sky.update(0);
  build(ctx, null);
  if (us && states) build(ctx, "us");
  if (library) build(ctx, "library");
  initScroll(registry);
  revealOnEnter();
  relayout();
}

init();
