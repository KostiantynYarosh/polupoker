import { useEffect, useRef, type CSSProperties } from 'react';
import { fmt } from './components';

// Казино внутри большой победы: монеты, купюры, барабаны с суммой, помехи.

interface Bit { kind: 'coin' | 'bill' | 'paper'; x: number; y: number; vx: number; vy: number; size: number; spin: number; rate: number; tilt: number; born: number; color: string; bounced: boolean }

const PAPER = ['#ffd84a', '#ff4b4b', '#27e0ff', '#ff3df0', '#fff', '#7dff6a'];

/** Монета и купюра рисуются один раз, дальше только копируются */
function sprites() {
  const make = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const el = document.createElement('canvas');
    el.width = w; el.height = h;
    draw(el.getContext('2d')!);
    return el;
  };
  const coin = make(96, 96, (c) => {
    const gold = c.createLinearGradient(14, 8, 82, 90);
    gold.addColorStop(0, '#fff6c2'); gold.addColorStop(0.35, '#ffd23f'); gold.addColorStop(0.7, '#e79a12'); gold.addColorStop(1, '#ffe27a');
    c.fillStyle = '#8a5200'; c.beginPath(); c.arc(48, 48, 47, 0, 7); c.fill();
    c.fillStyle = gold; c.beginPath(); c.arc(48, 48, 43, 0, 7); c.fill();
    c.strokeStyle = 'rgb(138 82 0 / .75)'; c.lineWidth = 4; c.beginPath(); c.arc(48, 48, 33, 0, 7); c.stroke();
    c.fillStyle = '#8a5200'; c.font = '900 50px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 48, 51);
  });
  const bill = make(150, 68, (c) => {
    c.fillStyle = '#2f6b3f'; c.fillRect(0, 0, 150, 68);
    c.fillStyle = '#b9deb0'; c.fillRect(3, 3, 144, 62);
    c.strokeStyle = '#2f6b3f'; c.lineWidth = 2.5; c.strokeRect(10, 10, 130, 48);
    c.beginPath(); c.arc(75, 34, 19, 0, 7); c.stroke();
    c.fillStyle = '#2f6b3f'; c.font = '900 28px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 75, 36);
    c.font = '900 14px sans-serif'; c.fillText('100', 28, 22); c.fillText('100', 122, 48);
  });
  return { coin, bill };
}

/** Денежный дождь: на удар из нижних углов бьют фонтаны монет, на джекпот сыплется сверху и копится кучей внизу. Время в мс от начала сцены */
export function MoneyRain({ hit, jack }: { hit: number; jack: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = innerWidth, h = innerHeight, unit = Math.min(w, h * 1.1) / 100, dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const { coin, bill } = sprites();
    const R = Math.random, g = h * 2.1;
    const busy = Math.min(1, Math.max(0.55, (w * h) / 900000)); // на маленьком экране хватает половины

    const bits: Bit[] = [];
    const add = (kind: Bit['kind'], born: number, at: Partial<Bit>) => bits.push({ kind, born, x: 0, y: 0, vx: 0, vy: 0, size: unit * (kind === 'coin' ? 5 + R() * 5 : kind === 'bill' ? 12 + R() * 5 : 1.6 + R() * 1.6), spin: R() * 6.3, rate: (R() < 0.5 ? -1 : 1) * (5 + R() * 11), tilt: R() * 6.3, color: PAPER[Math.floor(R() * PAPER.length)], bounced: false, ...at });
    for (let i = 0; i < 130 * busy; i++) {
      const left = i % 2 === 0, power = h * (1.25 + R() * 0.85);
      add('coin', hit + 60 + R() * 1300, { x: left ? -10 : w + 10, y: h * (0.92 + R() * 0.1), vx: (left ? 1 : -1) * w * (0.12 + R() * 0.62), vy: -power });
    }
    for (let i = 0; i < 190 * busy; i++) add('coin', jack + R() * 1500, { x: R() * w, y: -unit * 10, vx: (R() - 0.5) * w * 0.12, vy: h * (0.1 + R() * 0.5) });
    for (let i = 0; i < 44 * busy; i++) add('bill', jack + R() * 1100, { x: R() * w, y: -unit * 16, vy: h * (0.32 + R() * 0.3), rate: 2 + R() * 3 });
    for (let i = 0; i < 130 * busy; i++) add('paper', jack + R() * 900, { x: w / 2 + (R() - 0.5) * w * 0.2, y: h * 0.42, vx: (R() - 0.5) * w * 1.7, vy: -h * (0.2 + R() * 1.1) });

    // куча: высота столбиков вдоль нижнего края
    const step = unit * 3, heap = new Array<number>(Math.ceil(w / step) + 1).fill(0), top = h * 0.17;
    const pile = document.createElement('canvas');
    pile.width = canvas.width; pile.height = canvas.height;
    const pc = pile.getContext('2d')!;

    const put = (c: CanvasRenderingContext2D, b: Bit) => {
      const flip = Math.cos(b.spin), turn = b.kind === 'coin' ? b.tilt : b.tilt + Math.sin(b.spin * 0.6) * 0.6;
      const cos = Math.cos(turn) * dpr, sin = Math.sin(turn) * dpr, thin = Math.sign(flip || 1) * Math.max(0.14, Math.abs(flip));
      // монета вертится вокруг своей оси, поэтому сплющивается, а «$» не зеркалится
      c.setTransform(cos, sin, -sin * Math.abs(thin), cos * Math.abs(thin), b.x * dpr, b.y * dpr);
      if (b.kind === 'coin') c.drawImage(coin, -b.size / 2, -b.size / 2, b.size, b.size);
      else if (b.kind === 'bill') c.drawImage(bill, -b.size / 2, -b.size * 0.227, b.size, b.size * 0.453);
      else { c.fillStyle = b.color; c.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2); }
    };

    const from = performance.now();
    let frame = 0, last = from;
    const tick = (ms: number) => {
      frame = requestAnimationFrame(tick);
      const t = ms - from, dt = Math.min(0.05, (ms - last) / 1000);
      last = ms;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let k = bits.length - 1; k >= 0; k--) {
        const b = bits[k];
        if (t < b.born) continue;
        if (b.kind === 'coin') b.vy += g * dt;
        else if (b.kind === 'paper') { b.vy += (h * 0.45 - b.vy) * dt * 1.8; b.vx *= 1 - dt * 1.9; }
        else b.vx = Math.sin(b.spin) * w * 0.1; // купюра планирует
        b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.rate * dt;
        if (b.kind === 'coin' && b.vy > 0) {
          const i = Math.round(b.x / step), floor = h - (heap[i] ?? 0) - b.size * 0.2;
          if (heap[i] !== undefined && b.y >= floor) {
            if (!b.bounced) { b.bounced = true; b.y = floor; b.vy *= -0.28 - R() * 0.12; b.vx = b.vx * 0.4 + (R() - 0.5) * w * 0.08; }
            else {
              // легла: дальше живёт на картинке кучи и кадров не ест
              b.y = floor; b.spin = 1.15 + R() * 0.25; b.tilt = (R() - 0.5) * 0.7;
              put(pc, b);
              heap[i] = Math.min(top, heap[i] + b.size * 0.3);
              for (const j of [i - 1, i + 1]) if (heap[j] !== undefined) heap[j] = Math.min(top, Math.max(heap[j], heap[i] - b.size * 0.22));
              bits.splice(k, 1);
              continue;
            }
          }
        }
        if (b.y > h + b.size * 2) { bits.splice(k, 1); continue; }
        put(ctx, b);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(pile, 0, 0);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [hit, jack]);
  return <canvas ref={ref} className="win-money" />;
}

/** Сумма на барабанах игрового автомата: останавливаются слева направо, последний ровно к джекпоту */
export function SlotSum({ sum }: { sum: number }) {
  const chars = [...fmt(sum)], count = chars.filter((c) => /\d/.test(c)).length;
  let n = -1;
  return (
    <>
      {chars.map((c, i) => {
        if (!/\d/.test(c)) return <span key={i}>{c}</span>;
        n++;
        const strip = Array.from({ length: 10 * (2 + (n % 2)) + Number(c) + 1 }, (_, k) => k % 10);
        return <span key={i} className="win-reel"><i style={{ '--n': strip.length - 1, '--stop': count > 1 ? n / (count - 1) : 1 } as CSSProperties}>{strip.map((d, k) => <u key={k}>{d}</u>)}</i></span>;
      })}
    </>
  );
}

const fixed = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TEARS = (() => {
  const rnd = fixed(515);
  return Array.from({ length: 9 }, (_, i) => ({ top: `${(rnd() * 96).toFixed(1)}%`, height: `${(0.4 + rnd() ** 2 * 6).toFixed(1)}%`, '--jump': `${((rnd() - 0.5) * 60).toFixed(0)}vh`, '--slide': `${((rnd() - 0.5) * 50).toFixed(0)}vw`, '--late': `${(i * 0.022).toFixed(3)}s` }) as CSSProperties);
})();
const BLOCKS = (() => {
  const rnd = fixed(8080);
  return Array.from({ length: 26 }, (_, i) => ({ left: `${(rnd() * 100).toFixed(1)}%`, top: `${(rnd() * 100).toFixed(1)}%`, width: `${(2 + rnd() ** 2 * 16).toFixed(1)}vw`, height: `${(0.6 + rnd() * 3.4).toFixed(1)}vh`, background: ['#27e0ff', '#ff3df0', '#fff', '#000', '#ffd84a'][i % 5], '--jump': `${((rnd() - 0.5) * 40).toFixed(0)}vh`, '--slide': `${((rnd() - 0.5) * 40).toFixed(0)}vw`, '--late': `${(rnd() * 0.12).toFixed(3)}s` }) as CSSProperties);
})();

/** Помехи: рвутся строки, сыплются битые блоки. Включаются рывками, время рывков задано в стилях */
export const Glitch = () => (
  <div className="win-glitch">
    {TEARS.map((style, i) => <i key={i} className="win-tear" style={style} />)}
    {BLOCKS.map((style, i) => <i key={`b${i}`} className="win-block" style={style} />)}
  </div>
);
