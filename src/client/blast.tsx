import { useEffect, useRef, type CSSProperties } from 'react';

// Конец большой победы: компьютер не выдержал. Окна с ошибками, трещины, взрыв.

const fixed = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const ERRORS = [
  ['Банк', 'Фишки не помещаются в память'], ['Удача.exe', 'Программа не отвечает'], ['Видеокарта', 'Температура: 9999°'], ['Поли-тян', 'Кто-нибудь, вызовите пожарных'], ['Калькулятор', 'Таких чисел не бывает'],
  ['Диск C:', 'Заполнен деньгами'], ['Вентилятор', 'Улетел'], ['Полупокер', 'Слишком большая победа'], ['Монитор', 'Сейчас рванёт'],
];
const PLACES = (() => {
  const rnd = fixed(2718);
  return ERRORS.map((_, i) => ({ '--l': (4 + ((i * 37) % 70) + rnd() * 6).toFixed(0), top: `${(5 + ((i * 53) % 68) + rnd() * 6).toFixed(0)}%`, '--k': i / ERRORS.length }) as CSSProperties);
})();

/** Трещины от точки удара: ломаные лучи и куски колец между ними */
const crack = (seed: number, cx: number, cy: number) => {
  const rnd = fixed(seed), rays = 15, rings = [70, 150, 270];
  const at = (a: number, r: number) => `${(cx + Math.cos(a) * r).toFixed(0)} ${(cy + Math.sin(a) * r).toFixed(0)}`;
  const angles = Array.from({ length: rays }, (_, i) => ((i + rnd() * 0.7) / rays) * Math.PI * 2);
  let d = '';
  for (const a of angles) {
    const reach = 420 + rnd() * 900;
    d += `M${cx} ${cy}`;
    for (let r = 60; r < reach; r += 70 + rnd() * 90) d += `L${at(a + (rnd() - 0.5) * (16 / Math.sqrt(r)), r)}`;
  }
  for (const r of rings) angles.forEach((a, i) => { if (rnd() < 0.72) d += `M${at(a, r * (0.9 + rnd() * 0.2))}L${at(angles[(i + 1) % rays], r * (0.9 + rnd() * 0.2))}`; });
  return d;
};
const CRACKS = [crack(99, -330, -120), crack(1234, 300, 190)];

export const Overload = () => (
  <div className="win-overload">
    <div className="win-heat" />
    {ERRORS.map(([title, text], i) => (
      <div key={title} className="win-error" style={PLACES[i]}><p>{title}<i>×</i></p><div><b>!</b><span>{text}</span></div><u>ОК</u></div>
    ))}
    {CRACKS.map((d, i) => <svg key={i} className="win-crack" viewBox="-1000 -600 2000 1200" preserveAspectRatio="xMidYMid slice"><path d={d} /><path d={d} /></svg>)}
  </div>
);

interface Part { kind: 'fire' | 'smoke' | 'key' | 'glass' | 'spark'; x: number; y: number; vx: number; vy: number; size: number; turn: number; rate: number; life: number; late: number; zoom: number; mark: string; tri: number[] }

/** Взрыв на boom мс от начала сцены: чёрный экран разлетается осколками, под ним снова виден стол */
export function Blast({ boom }: { boom: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = innerWidth, h = innerHeight, unit = Math.min(w, h) / 100, big = Math.hypot(w, h), dpr = Math.min(devicePixelRatio || 1, 1.25), R = Math.random;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);

    const puff = (stops: [number, string][]) => {
      const el = document.createElement('canvas');
      el.width = el.height = 128;
      const c = el.getContext('2d')!, g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (const [at, color] of stops) g.addColorStop(at, color);
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
      return el;
    };
    const fire = puff([[0, 'rgb(255 250 220 / 1)'], [0.25, 'rgb(255 214 90 / .95)'], [0.55, 'rgb(255 110 20 / .7)'], [0.8, 'rgb(190 30 10 / .28)'], [1, 'rgb(120 10 0 / 0)']]);
    const smoke = puff([[0, 'rgb(70 70 74 / .75)'], [0.5, 'rgb(46 46 50 / .5)'], [1, 'rgb(20 20 22 / 0)']]);

    const parts: Part[] = [];
    const add = (kind: Part['kind'], p: Partial<Part>) => parts.push({ kind, x: w / 2, y: h / 2, vx: 0, vy: 0, size: unit * 5, turn: R() * 6.3, rate: (R() - 0.5) * 16, life: 1, late: 0, zoom: 1.5, mark: '', tri: [], ...p });
    const away = (speed: number) => { const a = R() * Math.PI * 2; return { vx: Math.cos(a) * speed, vy: Math.sin(a) * speed }; };
    for (let i = 0; i < 34; i++) add('smoke', { ...away(big * (0.12 + R() * 0.5)), size: unit * (26 + R() * 34), life: 0.75 + R() * 0.35, late: 0.05 + R() * 0.12, rate: (R() - 0.5) * 2 });
    // экран разбит на треугольники: сетка с разбросом, каждая клетка на два осколка
    const nx = Math.max(4, Math.round(w / 210)), ny = Math.max(4, Math.round(h / 170));
    const dots = Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => { const x = i % (nx + 1), y = Math.floor(i / (nx + 1)), inX = x > 0 && x < nx, inY = y > 0 && y < ny; return [(x + (inX ? (R() - 0.5) * 0.7 : 0)) * (w / nx), (y + (inY ? (R() - 0.5) * 0.7 : 0)) * (h / ny)]; });
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const p = y * (nx + 1) + x;
      for (const t of [[p, p + 1, p + nx + 1], [p + 1, p + nx + 2, p + nx + 1]]) {
        const cx = t.reduce((s, k) => s + dots[k][0], 0) / 3, cy = t.reduce((s, k) => s + dots[k][1], 0) / 3, a = Math.atan2(cy - h / 2, cx - w / 2), v = big * (0.35 + R() * 0.75);
        add('glass', { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - h * 0.15, turn: 0, rate: (R() - 0.5) * 9, zoom: 0.6 + R() * 1.8, life: 0.7 + R() * 0.35, tri: t.flatMap((k) => [dots[k][0] - cx, dots[k][1] - cy]) });
      }
    }
    for (let i = 0; i < 46; i++) add('fire', { ...away(big * R() * 0.75), size: unit * (22 + R() * 46), life: 0.34 + R() * 0.38, late: R() * 0.1, rate: (R() - 0.5) * 4 });
    for (let i = 0; i < 34; i++) add('key', { ...away(big * (0.35 + R() * 0.7)), size: unit * (4.5 + R() * 5), zoom: 1 + R() * 3, mark: 'ЙЦУКЕНГШЩФЫВАПРОЛД'[i % 18] });
    for (let i = 0; i < 70; i++) add('spark', { ...away(big * (0.6 + R() * 1.1)), size: unit * (0.4 + R() * 0.5), life: 0.4 + R() * 0.5 });

    const draw = (p: Part, t: number) => {
      const k = t / p.life, fade = Math.max(0, 1 - k), slow = (1 - Math.exp(-3.2 * t)) / 3.2, scale = 1 + p.zoom * t;
      const x = p.x + p.vx * slow * 1.7, y = p.y + p.vy * slow * 1.7 + (p.kind === 'fire' ? 0 : p.kind === 'smoke' ? -h * 0.12 * t : h * 0.55 * t * t);
      ctx.setTransform(dpr, 0, 0, dpr, x * dpr, y * dpr);
      if (p.kind === 'spark') {
        const len = 0.045 * fade;
        ctx.globalAlpha = fade; ctx.strokeStyle = '#ffe9a0'; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-p.vx * len, -p.vy * len); ctx.stroke();
        return;
      }
      ctx.rotate(p.turn + p.rate * t); ctx.scale(scale, scale);
      const s = p.size;
      if (p.kind === 'fire') { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade ** 0.7; ctx.drawImage(fire, -s / 2, -s / 2, s, s); ctx.globalCompositeOperation = 'source-over'; return; }
      if (p.kind === 'smoke') { ctx.globalAlpha = fade * 0.85; ctx.drawImage(smoke, -s / 2, -s / 2, s, s); return; }
      ctx.globalAlpha = Math.min(1, fade * 2.4);
      if (p.kind === 'glass') {
        const [ax, ay, bx, by, cx, cy] = p.tri;
        const g = ctx.createLinearGradient(ax, ay, cx, cy);
        g.addColorStop(0, '#30333a'); g.addColorStop(0.45, '#0b0c0e'); g.addColorStop(0.55, '#c9ced6'); g.addColorStop(0.62, '#14161a'); g.addColorStop(1, '#050506');
        ctx.fillStyle = g; ctx.strokeStyle = 'rgb(255 255 255 / .8)'; ctx.lineWidth = 1.4 / scale;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = '#0a0a0b'; ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s * 1.12, s * 0.16); ctx.fill();
        ctx.fillStyle = '#3a3d43'; ctx.beginPath(); ctx.roundRect(-s * 0.43, -s * 0.46, s * 0.86, s * 0.84, s * 0.13); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `700 ${s * 0.46}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.mark, 0, 0);
      }
    };

    const from = performance.now() + boom;
    let frame = 0;
    const tick = (ms: number) => {
      frame = requestAnimationFrame(tick);
      const t = (ms - from) / 1000;
      if (t < 0) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of parts) if (t >= p.late && t - p.late < p.life) draw(p, t - p.late);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [boom]);
  return <canvas ref={ref} className="win-blast" />;
}
