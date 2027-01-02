import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { WIN_MS, WIN_QUICK_MS } from '../shared/types';
import { fmt } from './components';
import { loadFinder } from './face';
import { ignite, rehearse, type Beats } from './kush-gl';

// Куш: чёрный лак и золото. По лаку бегут золотые трещины, взрыв.
// В замедлении встаёт литое «КУШ», потом рушится лавина фишек, слитков и камней. В конце всё проваливается, и под ним снова стол.
// Объёмное рисует kush-gl.ts, здесь свет, лицо и числа. Всё идёт по одним часам: это анимация k-clock на .k-gl.

const FULL: Beats = { cut: 0.1, burst: 0.65, sum: 2.6, exit: WIN_MS / 1000 - 0.62, ms: WIN_MS, quick: false };
const QUICK: Beats = { cut: 0.08, burst: 0.46, sum: 1.75, exit: WIN_QUICK_MS / 1000 - 0.55, ms: WIN_QUICK_MS, quick: true };
/** Наклон линии, от которой расходятся трещины: подъём на единицу ширины */
const SLOPE = 0.2;
/** Пока ждёт показа, сцена невидимо проходит по этим местам: трещины, взрыв, сумма. Браузер готовит всё нужное заранее, и показ идёт без рывков */
const warm = (b: Beats) => [b.cut * 0.5, b.cut + 0.06, b.burst - 0.1, b.burst + 0.05, b.burst + 0.2, b.burst + 0.26, b.burst + 0.36, b.burst + 0.5, b.burst + 0.64, b.burst + 1.1].map((t) => t * 1000);
const css = (style: Record<string, string | number>) => style as CSSProperties;

/** Один раз за страницу, в тихую минуту: готовит видеокарту к первому кушу */
let ready = false;
export const prepareWin = () => { if (!ready) { ready = true; loadFinder(); void rehearse(FULL, SLOPE); } };

/** Сумма: разряды прокручиваются и встают слева направо, последний ровно к моменту sum */
function Count({ sum }: { sum: number }) {
  const chars = [...fmt(sum)], total = chars.filter((c) => /\d/.test(c)).length;
  let n = -1;
  return chars.map((c, i) => {
    if (!/\d/.test(c)) return <span key={i}>{c}</span>;
    n++;
    const strip = Array.from({ length: 10 * (2 + (n % 2)) + Number(c) + 1 }, (_, k) => k % 10);
    return <span key={i} className="k-reel"><i style={css({ '--n': strip.length - 1, '--stop': total > 1 ? n / (total - 1) : 1 })}>{strip.map((d, k) => <u key={k}>{d}</u>)}</i></span>;
  });
}

/** waiting — сцена собрана, но ещё не видна. face стоит в медальоне; если это камера, kush-gl.ts находит в ней лицо и ставит по центру */
export function BigWin({ name, amount, face, quick, waiting = false, leaving }: { name: string; amount: number; face: ReactNode; quick: boolean; waiting?: boolean; leaving: boolean }) {
  const b = quick ? QUICK : FULL, root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), held = useRef<Animation[]>([]);
  const [flat, setFlat] = useState(false); // без WebGL: вместо объёмной сцены свет, плоское слово и сумма
  useLayoutEffect(() => {
    const now = root.current!.getAnimations({ subtree: true });
    if (waiting) held.current = now;
    const stops = waiting ? warm(b) : [0], all = [...new Set([...held.current, ...now])]; // плоский вид добавляет свои анимации уже после сборки
    let frame = 0, n = 0;
    const visit = () => { for (const a of all) a.currentTime = stops[n]; if (++n < stops.length) frame = requestAnimationFrame(visit); };
    for (const a of all) if (waiting) a.pause(); else a.play();
    if (waiting) visit(); else for (const a of all) a.currentTime = 0;
    return () => cancelAnimationFrame(frame);
  }, [waiting, b]);
  useEffect(() => {
    loadFinder();
    const host = stage.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fire = ignite(host, b, () => (still ? (b.exit - 0.1) : Number(host.getAnimations()[0]?.currentTime ?? b.ms) / 1000), SLOPE, () => setFlat(true));
    if (!fire) setFlat(true);
    return () => fire?.stop();
  }, [b]);
  return (
    <div ref={root} className={`cutin kush ${quick ? 'is-quick' : ''} ${waiting ? 'is-waiting' : ''} ${leaving ? 'is-leaving' : ''} ${flat ? 'is-flat' : ''}`} style={css({ '--burst': `${b.burst}s`, '--sum': `${b.sum}s`, '--exit': `${b.exit}s`, '--ms': `${b.ms}ms` })} aria-hidden="true">
      <div className="k-night" />
      <div className="k-sun" />
      <div className="k-rays" />
      <div className="k-coin"><div>{face}</div></div>
      <strong className="k-word">КУШ</strong>
      <div ref={stage} className="k-gl" />
      <div className="k-text"><b>+<Count sum={amount} /></b><span>{name}</span></div>
    </div>
  );
}
