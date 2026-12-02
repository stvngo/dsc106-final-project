/* The sky: the page's colours follow the story's clock.
   Each chapter names a sky state. Between two states the background colours blend with
   scroll position. Text and series colours do not blend, because a half-way grey text on
   a half-way grey page is unreadable: they switch between the light-page set and the
   dark-page set at the point where both read equally well. */

import { reducedMotion } from "./util.js";

const d3 = window.d3;

export const SKIES = {
  night:   { bg: "#0b0d12", surface: "#14171e" },
  dusk:    { bg: "#2b2030", surface: "#37293b" },
  day:     { bg: "#f3efe6", surface: "#fbf8f1" },
  golden:  { bg: "#f6e7cd", surface: "#fcf3e1" },
  ash:     { bg: "#dcdad5", surface: "#e9e7e2" },
  morning: { bg: "#eef0f1", surface: "#f8f9f9" },
};

/* Series colours are the first three slots of the validated categorical palette,
   with their own step for dark surfaces. */
const FG = {
  light: { ink: "#0b0b0b", "ink-2": "#4a4945", muted: "#666560", palisades: "#2a78d6", eaton: "#eb6834",
           hughes: "#1baf7a", other: "#8a8984", la: "#6250d6", accent: "#b4400e", ember: "#d9480f" },
  dark:  { ink: "#f0efec", "ink-2": "#c3c2b7", muted: "#96958f", palisades: "#3987e5", eaton: "#d95926",
           hughes: "#199e70", other: "#8f8e88", la: "#9085e9", accent: "#f2a65a", ember: "#ff8a3d" },
};

/* Chart chrome is the surface mixed with a share of the ink. */
const MIX = { line: 0.1, rule: 0.28, land: 0.05, coast: 0.3, night: 0.075, unmatched: 0.22, burned: 0.36, range: 0.22, summer: 0.3 };

function luminance(c) {
  const { r, g, b } = d3.rgb(c);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const darkPage = (bg) => contrast(bg, FG.dark.ink) > contrast(bg, FG.light.ink);

const HEAT_DARK = d3.interpolateRgbBasis(["#7a1c08", "#c93d0c", "#f47a1f", "#ffb84d", "#ffeeb5"]);
const HEAT_LIGHT = d3.interpolateRgbBasis(["#f2b26a", "#e77a25", "#c2410c", "#8f2208", "#521006"]);

let knots = [];            // [{ y, sky }] sorted by y; y is the document position of the viewport centre
let last = "";
let state = { dark: true, tokens: {} };
const listeners = [];

function tokensFor(a, b, t) {
  const bg = d3.interpolateRgb(SKIES[a].bg, SKIES[b].bg)(t);
  const surface = d3.interpolateRgb(SKIES[a].surface, SKIES[b].surface)(t);
  const dark = darkPage(bg);
  const fg = dark ? FG.dark : FG.light;
  const out = { bg, surface, ...fg };
  for (const [k, share] of Object.entries(MIX)) out[k] = d3.interpolateRgb(surface, fg.ink)(share);
  return { dark, tokens: out };
}

export const sky = {
  setKnots(list) { knots = list.slice().sort((p, q) => p.y - q.y); last = ""; },

  /* centre: document y of the middle of the viewport. */
  update(centre) {
    if (!knots.length) return;
    let i = d3.bisector((k) => k.y).right(knots, centre) - 1;
    i = Math.max(0, Math.min(knots.length - 1, i));
    const a = knots[i];
    const b = knots[Math.min(knots.length - 1, i + 1)];
    let t = b.y > a.y ? Math.max(0, Math.min(1, (centre - a.y) / (b.y - a.y))) : 0;
    if (a.sky === b.sky) t = 0;
    if (reducedMotion()) t = Math.round(t);
    t = Math.round(t * 200) / 200;
    const key = `${a.sky}|${b.sky}|${t}`;
    if (key === last) return;
    last = key;
    state = tokensFor(a.sky, b.sky, t);
    const root = document.documentElement;
    for (const [k, v] of Object.entries(state.tokens)) root.style.setProperty(`--${k}`, v);
    root.style.colorScheme = state.dark ? "dark" : "light";
    root.dataset.page = state.dark ? "dark" : "light";
    for (const fn of listeners) fn(state);
  },

  get dark() { return state.dark; },
  color(name) { return state.tokens[name]; },
  /* Sequential ramp for heatmaps: one hue, from the chart surface (near zero) to full strength. */
  ramp(t) { return d3.interpolateRgb(state.tokens.night || "#222", state.dark ? "#ffb35c" : "#a02d06")(Math.max(0, Math.min(1, t))); },
  /* Sequential ramp for fire power on maps. On a dark page brighter means more, like a glow;
     on a light page darker means more. */
  heat(t) { return (state.dark ? HEAT_DARK : HEAT_LIGHT)(Math.max(0, Math.min(1, t))); },
  /* For canvas charts, which cannot use CSS variables and must redraw when colours change. */
  onChange(fn) { listeners.push(fn); },
};
