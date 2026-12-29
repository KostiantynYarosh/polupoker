import { memo, useEffect, useRef, useState } from 'react';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ───────────────────────── снегопад за столом ─────────────────────────

interface Flake { x: number; y: number; r: number; fall: number; phase: number; sway: number; alpha: number }

const STEP = 10; // ширина столбика сугроба внизу
const DRIFT = 18; // выше сугроб внизу не растёт

/** Падающий снег и сугроб внизу. Занимает всю клетку стола вместе с отступами, чтобы лежать прямо на линии над кнопками. Под картами и местами игроков, поэтому ничего не закрывает */
export const Snowfall = memo(function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || w <= 0 || h <= 0) return;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.scale(dpr, dpr);

    // мягкая снежинка рисуется один раз, дальше только копируется
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const d = dot.getContext('2d')!;
    const glow = d.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, '#fff'); glow.addColorStop(0.45, 'rgb(255 255 255 / .85)'); glow.addColorStop(1, 'rgb(255 255 255 / 0)');
    d.fillStyle = glow; d.fillRect(0, 0, 32, 32);

    const make = (y: number): Flake => {
      const near = Math.random() ** 2; // ближних, крупных, меньше
      return { x: Math.random() * w, y, r: 1.4 + near * 3.4, fall: 16 + near * 34 + Math.random() * 8, phase: Math.random() * 6.3, sway: 6 + Math.random() * 12, alpha: 0.45 + near * 0.5 };
    };
    const flakes = Array.from({ length: Math.round(Math.min(190, Math.max(50, (w * h) / 4200))) }, () => make(Math.random() * h));
    const drift = Array.from({ length: Math.ceil(w / STEP) + 1 }, (_, i) => 8 + Math.sin(i * 0.23) * 2 + Math.sin(i * 0.071 + 2) * 2.5);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        ctx.globalAlpha = f.alpha;
        ctx.drawImage(dot, f.x + Math.sin(t * 0.6 + f.phase) * f.sway - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      ctx.globalAlpha = 0.9;
      const fill = ctx.createLinearGradient(0, h - 8, 0, h + 4);
      fill.addColorStop(0, '#fff'); fill.addColorStop(1, '#aeb3ba');
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(0, h - drift[0]);
      for (let i = 1; i < drift.length; i++) {
        const x = (i - 1) * STEP;
        ctx.quadraticCurveTo(x, h - drift[i - 1], x + STEP / 2, h - (drift[i - 1] + drift[i]) / 2);
      }
      ctx.lineTo(w, h - drift[drift.length - 1]); ctx.lineTo(w, h); ctx.fill();
    };

    if (still()) { draw(0); return; }

    const room = canvas.closest('.room');
    let frame = 0, last = performance.now(), gale = 0;
    const tick = (ms: number) => {
      frame = requestAnimationFrame(tick);
      if (ms - last < 30) return; // тридцати кадров снегу хватает, остальное время нужно камерам
      const dt = Math.min(0.1, (ms - last) / 1000), t = ms / 1000;
      last = ms;
      const wind = Math.sin(t * 0.11) * 9 + Math.sin(t * 0.037) * 7;
      // большая победа поднимает метель, потом она сама стихает
      gale += ((room?.classList.contains('is-quaking') ? 1 : 0) - gale) * Math.min(1, dt * 2.5);
      for (const f of flakes) {
        f.y += f.fall * dt * (1 + gale * 3); f.x += (wind + gale * 620) * (f.fall / 40) * dt;
        if (f.x < -20) f.x += w + 40; else if (f.x > w + 20) f.x -= w + 40;
        const i = Math.max(0, Math.min(drift.length - 1, Math.round((f.x + Math.sin(t * 0.6 + f.phase) * f.sway) / STEP)));
        if (f.y < h - drift[i]) continue;
        drift[i] = Math.min(DRIFT, drift[i] + f.r * 0.22);
        // снег осыпается на соседей, острых пиков не бывает
        for (const j of [i - 1, i + 1]) if (j >= 0 && j < drift.length && drift[i] - drift[j] > 1.5) { const slip = (drift[i] - drift[j]) / 4; drift[i] -= slip; drift[j] += slip; }
        Object.assign(f, make(-6));
      }
      draw(t);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [w, h]);

  return <canvas ref={ref} className="snowfall" aria-hidden="true" />;
});

// ───────────────────────── сугроб на вебке ─────────────────────────

/** Плавный шум вдоль прямой, от 0 до 1 */
const ripple = (rnd: () => number) => {
  const v = Array.from({ length: 64 }, rnd);
  return (x: number) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return v[i & 63] * (1 - s) + v[(i + 1) & 63] * s; };
};

const ROOM = 34; // запас холста вокруг вебки

/** Рисует сугроб на крае шириной w: толстый до самых боков, снизу свисает комьями. Высота и комья в пикселях, поэтому на широкой вебке не растягивается */
function drawCap(canvas: HTMLCanvasElement, w: number, h: number, seed: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx || w <= 0) return;
  let a = 7;
  for (const c of seed) a = (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 2 ** 32; };
  const heaps = ripple(rnd), lumps = ripple(rnd), drops = ripple(rnd), grain = ripple(rnd), crumbs = ripple(rnd);

  const T = Math.max(13, Math.min(22, h * 0.15)), over = 5; // толщина и насколько свисает за бока
  const dpr = Math.min(devicePixelRatio || 1, 2), W = w + ROOM * 2, H = ROOM * 2;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  ctx.scale(dpr, dpr); ctx.translate(ROOM, ROOM);

  const top: [number, number][] = [], low: [number, number][] = [];
  for (let x = -over; x <= w + over; x += 1.25) {
    const e = Math.min(x + over, w + over - x); // до ближнего бока
    const round = Math.sqrt(1 - (1 - Math.min(1, e / (T * 0.62))) ** 2);
    const sag = T * 0.32 * Math.exp(-((e / (T * 0.7)) ** 2)); // на углах снег сползает вниз
    top.push([x, sag - round * T * (0.6 + heaps(x / 34) * 0.3 + lumps(x / 11) * 0.16) + (grain(x / 2.6) - 0.5) * 1.5]);
    low.push([x, sag + round * (1.5 + drops(x / 9.5) ** 2 * T * 0.62) + (crumbs(x / 2.4) - 0.5) * 1.3]);
  }
  const shape = new Path2D();
  [...top, ...low.reverse()].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();

  ctx.save();
  ctx.shadowColor = 'rgb(0 0 0 / .55)'; ctx.shadowBlur = 5 * dpr; ctx.shadowOffsetY = 2 * dpr;
  ctx.fillStyle = '#8f98a6'; ctx.fill(shape);
  ctx.restore();

  // тень остаётся только у нижней кромки: тот же сугроб, раз за разом светлее и чуть выше
  ctx.globalCompositeOperation = 'source-atop';
  const tones = ['#a5adb9', '#b9c0ca', '#ccd2da', '#dde1e7', '#ebeef1', '#f7f8fa', '#fff'];
  tones.forEach((tone, i) => { ctx.save(); ctx.translate(0, -(i + 1) * T * 0.062); ctx.fillStyle = tone; ctx.fill(shape); ctx.restore(); });
  // зёрна: тёмные ямки и светлые искры
  for (let i = 0; i < w * 0.9; i++) {
    const s = 0.6 + rnd() * 1.1;
    ctx.fillStyle = rnd() < 0.62 ? `rgb(112 124 144 / ${(0.12 + rnd() * 0.25).toFixed(2)})` : 'rgb(255 255 255 / .9)';
    ctx.fillRect(-over + rnd() * (w + over * 2), -T + rnd() * T * 1.7, s, s);
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** Снег на верхнем крае вебки: понемногу растёт, а если вебку потянуть, осыпается и копится заново */
export const SnowCap = memo(function SnowCap({ seed }: { seed: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, cam = canvas?.parentElement;
    if (!canvas || !cam) return;
    const watch = new ResizeObserver(() => drawCap(canvas, cam.clientWidth, cam.clientHeight, seed));
    watch.observe(cam);
    return () => watch.disconnect();
  }, [seed]);
  return <canvas ref={ref} className="snowcap" style={{ left: -ROOM, top: -ROOM }} aria-hidden="true" />;
});
