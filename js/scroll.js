/* Scroll engine. The only place that listens to scrolling. One frame loop:
   - tells a pinned chart which text card is in view (chart.step),
   - gives pinned and revealing charts a 0..1 progress (chart.progress),
   - moves the sky, and keeps the rail at the top up to date. */

import { sky } from "./sky.js";
import { clamp, reducedMotion } from "./util.js";

let charts = new Map();      // chart root element -> chart api
let targets = [];            // elements that receive progress
let scrollies = [];          // pinned charts with text cards that are not placed by time
let timedCards = [];         // text cards placed by time, faded by distance from their reading position
let chapters = [];
let railNote = null;         // set by a chart to replace the chapter title (the fire's clock)
let ticking = false;
let lastWidth = 0;

const chartIn = (el) => charts.get(el.matches("[data-chart]") ? el : el.querySelector("[data-chart]"));

export function setRailNote(text) {
  railNote = text;
}

function layout() {
  const vh = window.innerHeight;
  const y0 = window.scrollY;

  // Cards in a timed scrolly sit where their moment falls in the scroll.
  for (const sc of document.querySelectorAll(".scrolly[data-timed]")) {
    const run = sc.getBoundingClientRect().height - vh;
    // On a narrow screen the cards sit low, under the map; on a wide one beside it.
    const narrow = window.matchMedia("(max-width: 880px)").matches;
    for (const card of sc.querySelectorAll(".step[data-p]")) {
      const at = narrow ? vh - card.offsetHeight - 16 : vh * 0.5 - card.offsetHeight / 2;
      const top = +card.dataset.p * run + at;
      const hold = (+card.dataset.hold || 0) * run;       // scroll distance this card stays put for
      if (card._track) {
        // A card the chart pauses on rides in a taller track and sticks at its reading position
        // for the length of the pause. The browser does the sticking, so the card does not shake.
        card._track.style.top = `${top - hold / 2}px`;
        card._track.style.height = `${card.offsetHeight + hold}px`;
        card.style.top = `${at}px`;
      } else {
        card.style.top = `${top}px`;
      }
    }
  }

  const knots = [];
  for (const el of document.querySelectorAll("[data-sky]")) {
    const r = el.getBoundingClientRect();
    const top = r.top + y0;
    if (el.dataset.sky === "clock") {
      const api = chartIn(el);
      for (const s of api?.skyStops?.() ?? []) knots.push({ y: top + s.p * (r.height - vh) + vh / 2, sky: s.sky });
    } else {
      const inset = Math.min(vh * 0.25, r.height / 2);
      knots.push({ y: top + inset, sky: el.dataset.sky }, { y: top + r.height - inset, sky: el.dataset.sky });
    }
  }
  sky.setKnots(knots);
}

function frame() {
  ticking = false;
  const vh = window.innerHeight;
  const y = window.scrollY;
  sky.update(y + vh / 2);
  updateSteps(vh);
  fadeTimedCards(vh);

  for (const t of targets) {
    const r = t.el.getBoundingClientRect();
    const p = t.pinned
      ? clamp(-r.top / Math.max(1, r.height - vh))
      : clamp((vh - r.top) / (r.height + vh));
    if (p === t.last) continue;
    t.last = p;
    chartIn(t.el)?.progress?.(p);
  }

  // Rail: overall progress, current chapter, and the clock when a chart supplies one.
  const total = document.documentElement.scrollHeight - vh;
  document.getElementById("rail-bar").style.transform = `scaleX(${clamp(y / Math.max(1, total))})`;
  let active = 0;
  chapters.forEach((c, i) => { if (c.el.getBoundingClientRect().top <= vh * 0.5) active = i; });
  chapters.forEach((c, i) => c.dot.setAttribute("aria-current", i === active ? "true" : "false"));
  const note = railNote ?? chapters[active]?.title ?? "";
  const noteEl = document.getElementById("rail-note");
  if (noteEl.textContent !== note) noteEl.textContent = note;
  document.getElementById("rail").classList.toggle("is-top", y < vh * 0.4);
}

function requestFrame() {
  if (!ticking) { ticking = true; requestAnimationFrame(frame); }
}

function buildRail() {
  const list = document.getElementById("rail-dots");
  chapters = [...document.querySelectorAll("[data-chapter]")].map((el) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = `#${el.id}`;
    a.title = el.dataset.chapter;
    a.setAttribute("aria-label", el.dataset.chapter);
    li.append(a);
    list.append(li);
    return { el, title: el.dataset.chapter, dot: a };
  });
}

/* The active card of a pinned chart is the last one whose top has passed a line 62% down the
   screen, or, with data-trigger, the last one whose middle has passed a line that far down the
   screen ("center" is 0.5; a number such as 0.72 switches earlier). Working it out from positions on every frame (instead of from enter and exit events)
   keeps the chart in the right state after a fast scroll or a jump from the rail. */
function updateSteps(vh) {
  for (const sc of scrollies) {
    let idx = -1;
    sc.steps.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (sc.line ? (r.top + r.bottom) / 2 <= vh * sc.line : r.top <= vh * 0.62) idx = i;
    });
    if (idx === sc.active) continue;
    sc.active = idx;
    sc.steps.forEach((el, i) => el.classList.toggle("is-active", i === idx));
    chartIn(sc.el)?.step?.(idx < 0 ? null : sc.steps[idx].dataset.step);
  }
}

/* Cards of a timed scrolly fade in as they reach their reading position and fade out as they
   leave it, so only one moment of the story is in focus at a time. A card with data-hold (the
   chart pauses there) is held at its reading position by its sticky track (see layout), so here
   it simply reads as centred for the length of the pause. */
function fadeTimedCards(vh) {
  const narrow = window.matchMedia("(max-width: 880px)").matches;
  for (const card of timedCards) {
    const r = card.getBoundingClientRect();
    const mid = (r.top + r.bottom) / 2 - (card._ty || 0);      // where the card is, without its fade offset
    const anchor = narrow ? vh - r.height / 2 - 16 : vh / 2;
    const d = Math.abs(mid - anchor) / (vh / 2);
    const o = Math.round(clamp(1 - (d - 0.28) / 0.42) * 50) / 50;
    const ty = reducedMotion() ? 0 : (1 - o) * 14;
    if (card._o === o && card._ty === ty) continue;
    card._o = o;
    card._ty = ty;
    card.style.opacity = o;
    card.style.transform = ty ? `translateY(${ty.toFixed(1)}px)` : "";
    card.style.visibility = o === 0 ? "hidden" : "";
  }
}

/* registry: Map of chart root element -> chart api. */
export function initScroll(registry) {
  charts = registry;
  targets = [...document.querySelectorAll("[data-progress]")].map((el) => ({ el, pinned: el.dataset.progress === "pinned", last: -1 }));
  scrollies = [...document.querySelectorAll(".scrolly:not([data-timed])")].map((el) => ({
    el, steps: [...el.querySelectorAll(".step")], active: -2,
    line: el.dataset.trigger === "center" ? 0.5 : +el.dataset.trigger || 0,
  }));
  timedCards = [...document.querySelectorAll(".scrolly[data-timed] .step")];
  // Cards the chart pauses on get a track to stick inside (positioned in layout()).
  for (const card of timedCards) {
    if (!card.dataset.hold || card._track) continue;
    const track = document.createElement("div");
    track.className = "hold-track";
    card.before(track);
    track.append(card);
    card._track = track;
  }
  buildRail();
  layout();
  frame();

  window.addEventListener("scroll", requestFrame, { passive: true });
  let pending = null;
  lastWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      // Mobile browsers fire resize when the address bar hides: only redraw on a width change.
      if (window.innerWidth !== lastWidth) {
        lastWidth = window.innerWidth;
        for (const api of new Set(charts.values())) api.resize?.();
      }
      relayout();
    }, 150);
  });
  // Fonts and late charts change heights after the first layout.
  document.fonts?.ready.then(relayout);
  window.addEventListener("load", relayout);
}

export function relayout() {
  layout();
  for (const t of targets) t.last = -1;
  requestFrame();
}
