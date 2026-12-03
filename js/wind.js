/* Wind. Thin streaks blow across the page, behind the text and charts, while the chapter about
   wind-driven fires is on screen. Decoration only: it encodes no data, and it does not run when
   the reader has asked for reduced motion. Santa Ana winds blow from the north-east, so the
   streaks cross the screen from the upper right to the lower left. */
import { reducedMotion } from "./util.js";

const ANGLE = (14 * Math.PI) / 180;      // below horizontal
const DX = -Math.cos(ANGLE);
const DY = Math.sin(ANGLE);

export function initWind(section) {
  if (!section || reducedMotion()) return;
  const canvas = document.createElement("canvas");
  canvas.className = "wind";
  canvas.setAttribute("aria-hidden", "true");
  document.querySelector("main").before(canvas);
  const c = canvas.getContext("2d");
  let W = 0, H = 0, streaks = [], shown = 0, target = 0, last = 0, running = false, ink = "#fff", frames = 0;

  const spawn = (anywhere) => ({
    x: anywhere ? Math.random() * W * 1.3 : W + Math.random() * W * 0.3,
    y: Math.random() * H * 1.2 - H * 0.2,
    len: 50 + Math.random() * 150,
    speed: 0.5 + Math.random() * 0.9,        // px per ms
    alpha: 0.06 + Math.random() * 0.14,
    phase: Math.random() * 6.28,
  });

  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    streaks = Array.from({ length: Math.round(Math.min(90, (W * H) / 16000)) }, () => spawn(true));
  }

  function frame(now) {
    const dt = Math.min(50, now - (last || now));
    last = now;
    shown += Math.sign(target - shown) * Math.min(Math.abs(target - shown), dt / 700);
    if (frames++ % 30 === 0) ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || ink;
    c.clearRect(0, 0, W, H);
    if (shown <= 0 && target === 0) { running = false; return; }
    const gust = 0.75 + 0.3 * Math.sin(now / 1900) + 0.15 * Math.sin(now / 630);      // the wind comes in gusts
    c.strokeStyle = ink;
    c.lineWidth = 1;
    c.lineCap = "round";
    for (let i = 0; i < streaks.length; i++) {
      const s = streaks[i];
      const v = s.speed * gust * dt;
      s.x += DX * v;
      s.y += DY * v + Math.sin(now / 900 + s.phase) * 0.15;
      if (s.x + s.len < 0 || s.y - s.len > H) { streaks[i] = spawn(false); continue; }
      c.globalAlpha = s.alpha * shown;
      c.beginPath();
      c.moveTo(s.x, s.y);
      c.lineTo(s.x - DX * s.len, s.y - DY * s.len);
      c.stroke();
    }
    requestAnimationFrame(frame);
  }

  size();
  window.addEventListener("resize", size);
  new IntersectionObserver(([e]) => {
    target = e.isIntersecting ? 1 : 0;
    if (target && !running) { running = true; last = 0; requestAnimationFrame(frame); }
  }, { rootMargin: "-20% 0px -20% 0px" }).observe(section);
}
