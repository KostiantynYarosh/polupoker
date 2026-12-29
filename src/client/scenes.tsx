import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { COMBO_LEAD_MS, COMBO_MS, CUTIN_MS, CUTIN_QUEUE, type Card, type SeatView, type TableView } from '../shared/types';
import { Blast, Overload } from './blast';
import { CardView } from './components';
import { useEyes } from './eyes';
import { Suit } from './icons';
import { Glitch, MoneyRain, SlotSum } from './jackpot';

// Врезки поверх стола: лицо на олл-ин, комбинация победителя на вскрытии и буря на большой выигрыш. Кликам не мешают.

/** Врезка для комбинации по её силе: [надпись, рисунок движения] */
const COMBOS: Record<number, [string, string]> = {
  3: ['СЕТ', 'set'],
  4: ['СТРИТ', 'straight'],
  5: ['ФЛЕШ', 'flush'],
  6: ['ФУЛЛ-ХАУС', 'full'],
  7: ['КАРЕ', 'quads'],
  8: ['СТРИТ-ФЛЕШ', 'dragon'],
  9: ['РОЯЛ-ФЛЕШ', 'royal'],
};

type Scene = { id: number; seat: SeatView } & ({ kind: 'allin' } | { kind: 'combo'; rank: number; names: string } | { kind: 'win'; quick: boolean });
const LEAVE_MS = 200;
// куш укладывается в паузу после раздачи: 6,5 с после вскрытия, 3,5 с, если все сбросили
const WIN_LEAD_MS = 200, WIN_MS = 6100, WIN_QUICK_MS = 3300;
/** Когда бьёт катана, мс от начала сцены */
export const winHit = (quick: boolean) => (quick ? 850 : 2000);
/** Через сколько после удара «КУШ» превращается в «ДЖЕКПОТ»; то же число в стилях, --jack */
const winJack = (quick: boolean) => (quick ? 900 : 1400);
/** Через сколько после удара компьютер взрывается; в стилях это --boom */
const winBoom = (quick: boolean) => (quick ? 1750 : 3100);
const list = new Intl.ListFormat('ru');
let sceneId = 0;

/** Фишки игроков в начале раздачи: по ним видно, сколько человек выиграл на самом деле, без своих же вернувшихся ставок */
interface Start { hand: string; chips: Map<string, number>; average: number }

function startOf(view: TableView): Start {
  const seats = view.seats.filter((s): s is SeatView => !!s && s.stack + s.bet > 0);
  const chips = new Map(seats.map((s) => [s.playerId, s.stack + s.bet]));
  return { hand: `${view.code} ${view.handNo}`, chips, average: [...chips.values()].reduce((a, b) => a + b, 0) / (chips.size || 1) };
}

/** Большая победа: чистыми не меньше 60% среднего стека за столом и не меньше 30 больших блайндов */
function bigWinner(view: TableView, start: Start): SeatView | null {
  const net = (s: SeatView) => s.stack - (start.chips.get(s.playerId) ?? Infinity);
  const top = view.seats.filter((s): s is SeatView => !!s && s.won > 0).sort((a, b) => net(b) - net(a))[0];
  return top && net(top) >= Math.max(start.average * 0.6, view.settings.bigBlind * 30) ? top : null;
}

/** Сравнивает два соседних состояния стола: кто пошёл олл-ин и чем выиграли на вскрытии */
function newScenes(was: TableView, view: TableView, start: Start | null): Scene[] {
  if (was.code !== view.code || was.handNo !== view.handNo) return [];
  const out: Scene[] = [];
  for (const s of view.seats) {
    const before = s && was.seats[s.idx];
    // блайнд на последние фишки олл-ином не объявляем: человек ничего не решал
    if (s && before?.playerId === s.playerId && s.allIn && !before.allIn && s.lastAction === 'Олл-ин') out.push({ id: ++sceneId, kind: 'allin', seat: s });
  }
  if (view.phase === 'showdown' && was.phase !== 'showdown') {
    const winners = view.seats.filter((s): s is SeatView => !!s && s.won > 0 && s.handRank !== null).sort((a, b) => b.handRank! - a.handRank! || b.won - a.won);
    const top = winners[0];
    if (top && COMBOS[top.handRank!]) out.push({ id: ++sceneId, kind: 'combo', seat: top, rank: top.handRank!, names: list.format(winners.filter((s) => s.handName === top.handName).map((s) => s.name)) });
    const lucky = start && bigWinner(view, start);
    if (lucky) out.push({ id: ++sceneId, kind: 'win', seat: lucky, quick: lucky.handRank === null });
  }
  return out;
}

export function useScene(view: TableView): { scene: Scene | null; leaving: boolean } {
  const prev = useRef<TableView | null>(null);
  const start = useRef<Start | null>(null);
  const [queue, setQueue] = useState<Scene[]>([]);
  const [shown, setShown] = useState(0); // какая врезка уже выдержала паузу перед показом
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const was = prev.current;
    prev.current = view;
    // зашли посреди раздачи: сколько у кого было, не знаем, большую победу пропускаем
    if (was && (was.code !== view.code || was.handNo !== view.handNo)) start.current = was.code === view.code ? startOf(view) : null;
    const add = was && was !== view ? newScenes(was, view, start.current) : [];
    if (add.length) setQueue((q) => add.reduce((all, s) => (s.kind === 'allin' && all.length >= CUTIN_QUEUE ? all : [...all, s]), q));
  }, [view]);
  const scene = queue[0] ?? null;
  useEffect(() => {
    if (!scene) return;
    const [lead, ms] = scene.kind === 'allin' ? [0, CUTIN_MS] : scene.kind === 'win' ? [WIN_LEAD_MS, scene.quick ? WIN_QUICK_MS : WIN_MS] : [COMBO_LEAD_MS, COMBO_MS[scene.rank]];
    const on = setTimeout(() => setShown(scene.id), lead);
    const out = setTimeout(() => setLeaving(true), lead + ms - LEAVE_MS);
    const end = setTimeout(() => { setLeaving(false); setQueue((q) => q.slice(1)); }, lead + ms);
    return () => { clearTimeout(on); clearTimeout(out); clearTimeout(end); };
  }, [scene?.id]);
  return { scene: scene && (scene.kind === 'allin' || shown === scene.id) ? scene : null, leaving };
}

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ── линии скорости: тонкие клинья вдоль полосы, рисунок один и тот же ──
const wedges = (count: number, seed: number) => {
  const rnd = random(seed);
  let d = '';
  for (let i = 0; i < count; i++) {
    const y = rnd() * 100, h = 0.25 + rnd() ** 3 * 2.6, from = rnd() * 1000, len = 180 + rnd() * 620;
    // рисунок повторяется каждые 1000 единиц, чтобы бежать без шва
    for (const at of [from - 1000, from, from + 1000]) d += `M${at.toFixed(0)} ${y.toFixed(1)}L${(at + len).toFixed(0)} ${(y - h / 2).toFixed(2)}V${(y + h / 2).toFixed(2)}Z`;
  }
  return d;
};
const FAR = wedges(46, 7), NEAR = wedges(20, 4242);

const Lines = () => (
  <>
    <svg className="cutin-lines" viewBox="0 0 1000 100" preserveAspectRatio="none"><path d={FAR} /></svg>
    <svg className="cutin-lines is-near" viewBox="0 0 1000 100" preserveAspectRatio="none"><path d={NEAR} /></svg>
  </>
);

// ── линии фокуса: неровные иглы от краёв экрана к середине, как в манге перед ударом ──
const needles = (count: number, seed: number, reach: number) => {
  const rnd = random(seed);
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, half = 0.002 + rnd() ** 3 * 0.017, tip = reach + rnd() * 260;
    const at = (r: number, angle: number) => `${(Math.cos(angle) * r).toFixed(1)} ${(Math.sin(angle) * r).toFixed(1)}`;
    d += `M${at(tip, a)}L${at(1500, a - half)}L${at(1500, a + half)}Z`;
  }
  return d;
};
const FOCUS_FAR = needles(110, 77, 330), FOCUS_NEAR = needles(44, 991, 430);

export function CutIn({ name, face, leaving }: { name: string; face: ReactNode; leaving: boolean }) {
  return (
    <div className={`cutin ${leaving ? 'is-leaving' : ''}`} aria-hidden="true">
      <div className="cutin-band">
        <Lines />
        <div className="cutin-face"><div>{face}</div></div>
        <div className="cutin-text"><strong><b>ОЛЛ-</b><b>ИН</b></strong><span>{name}</span></div>
      </div>
    </div>
  );
}

/** Масти потоком вдоль полосы: два одинаковых куска подряд, чтобы бежать без шва */
function SuitStream({ suit }: { suit: string }) {
  const marks = useMemo(() => {
    const rnd = random(311);
    return Array.from({ length: 22 }, (_, i) => ({ left: `${(i / 22) * 100 + rnd() * 3}%`, top: `${rnd() * 100}%`, '--s': 0.35 + rnd() ** 2 * 1.5, '--turn': `${rnd() * 60 - 30}deg` }) as CSSProperties);
  }, []);
  const half = (key: string) => <div key={key}>{marks.map((style, i) => <i key={i} style={style}><Suit suit={suit} /></i>)}</div>;
  return <div className="combo-stream">{half('a')}{half('b')}</div>;
}

/** Масти разлетаются из середины экрана */
function SuitBurst({ suit }: { suit: string }) {
  const marks = useMemo(() => {
    const rnd = random(58);
    return Array.from({ length: 26 }, (_, i) => {
      const a = ((i + rnd() * 0.8) / 26) * Math.PI * 2;
      return { '--x': Math.cos(a).toFixed(3), '--y': Math.sin(a).toFixed(3), '--s': 0.6 + rnd() * 1.3, '--turn': `${rnd() * 240 - 120}deg`, animationDelay: `${(rnd() * -1.1).toFixed(2)}s` } as CSSProperties;
    });
  }, []);
  return <div className="combo-burst">{marks.map((style, i) => <i key={i} style={style}><Suit suit={suit} /></i>)}</div>;
}

/** Комбинация победителя. До фулл-хауса — полоса, как на олл-ин; каре и сильнее занимают весь экран */
export function Combo({ rank, cards, names, face, leaving }: { rank: number; cards: Card[]; names: string; face: ReactNode; leaving: boolean }) {
  const [word, kind] = COMBOS[rank];
  const suit = cards[0]?.[1] ?? 's';
  const red = suit === 'h' || suit === 'd';
  const text = (
    <>
      <div className="combo-cards">
        {cards.map((c, i) => <div key={c} className={rank === 6 && i > 2 ? 'is-pair' : undefined} style={{ '--i': i, '--mid': i - (cards.length - 1) / 2 } as CSSProperties}><CardView card={c} /></div>)}
      </div>
      <strong>{word}</strong>
      <span className="combo-names">{names}</span>
    </>
  );
  const vars = { '--ms': `${COMBO_MS[rank]}ms`, '--letters': word.length, '--count': cards.length } as CSSProperties;
  return (
    <div className={`cutin combo is-${kind} ${rank > 6 ? 'is-full-screen' : ''} ${red ? 'is-red-suit' : ''} ${leaving ? 'is-leaving' : ''}`} style={vars} aria-hidden="true">
      <div className="combo-shake">
        {rank > 6 ? (
          <>
            <div className="combo-back" />
            <div className="combo-focus">
              {[FOCUS_FAR, FOCUS_NEAR].map((d) => <svg key={d.length} viewBox="-1000 -1000 2000 2000" preserveAspectRatio="xMidYMid slice"><path d={d} /></svg>)}
            </div>
            {rank > 7 && <SuitBurst suit={suit} />}
            <div className="combo-center">
              <div className="combo-face"><div>{face}</div></div>
              {text}
            </div>
          </>
        ) : (
          <div className="cutin-band">
            {rank === 3 && <><i className="combo-cut" /><i className="combo-cut" /><i className="combo-cut" /></>}
            {rank === 6 && <><i className="combo-half" /><i className="combo-half is-low" /></>}
            {rank === 5 ? <SuitStream suit={suit} /> : <Lines />}
            <div className="cutin-face"><div>{face}</div></div>
            <div className="combo-text">{text}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── большая победа ──

/** Молния: ломаная от края экрана к середине */
const bolts = (seed: number) => {
  const rnd = random(seed);
  return Array.from({ length: 11 }, (_, i) => {
    const a = ((i + rnd() * 0.7) / 11) * Math.PI * 2;
    let d = '';
    for (let k = 0; k <= 8; k++) {
      const r = 1250 - k * 118, off = k === 8 ? 0 : (rnd() - 0.5) * 190;
      d += `${k ? 'L' : 'M'}${(Math.cos(a) * r - Math.sin(a) * off).toFixed(0)} ${(Math.sin(a) * r + Math.cos(a) * off).toFixed(0)}`;
    }
    return d;
  });
};
const BOLTS = bolts(2024);

/** Аура: пламя обтекает лицо снизу и рвётся языками вверх */
const aura = (seed: number, wide: number, tall: number) => {
  const rnd = random(seed), n = 9;
  let d = `M${-wide} 60`;
  for (let i = 0; i < n; i++) {
    const x = (k: number) => -wide + (k / n) * wide * 2, mid = 1 - Math.abs((i + 0.5) / n - 0.5) * 2; // посередине языки выше
    const tip = -(tall * (0.4 + mid * 0.6) * (0.8 + rnd() * 0.35)), lean = (rnd() - 0.5) * 90;
    const dip = i === n - 1 ? 60 : -(120 + mid * 230 + rnd() * 60);
    d += `Q${(x(i) - 30).toFixed(0)} ${(tip * 0.45).toFixed(0)} ${(x(i + 0.5) + lean).toFixed(0)} ${tip.toFixed(0)}Q${(x(i + 0.7) + 20).toFixed(0)} ${(tip * 0.55).toFixed(0)} ${x(i + 1).toFixed(0)} ${dip.toFixed(0)}`;
  }
  return `${d}C${wide} ${wide * 0.75} ${wide * 0.5} ${wide} 0 ${wide}S${-wide} ${wide * 0.75} ${-wide} 60Z`;
};
const AURAS = [aura(31, 470, 900), aura(77, 420, 760), aura(5, 375, 610)];

/** Разлёт по кругу: у каждой частицы своё направление, размер, поворот и задержка от удара */
const spray = (count: number, seed: number, spread: number, extra: (rnd: () => number, a: number) => Record<string, string | number> = () => ({})) => {
  const rnd = random(seed);
  return Array.from({ length: count }, (_, i) => {
    const a = ((i + rnd()) / count) * Math.PI * 2;
    return { '--x': Math.cos(a).toFixed(3), '--y': Math.sin(a).toFixed(3), '--s': (0.6 + rnd() ** 2 * 2.6).toFixed(2), '--turn': `${(rnd() * 720 - 360).toFixed(0)}deg`, '--late': `${(rnd() * spread).toFixed(2)}s`, ...extra(rnd, a) } as CSSProperties;
  });
};
const SPARKS = spray(48, 907, 1.1);
const SHARDS = spray(26, 411, 0.05, (rnd) => ({ clipPath: `polygon(${(rnd() * 40).toFixed(0)}% 0, 100% ${(20 + rnd() * 60).toFixed(0)}%, ${(rnd() * 70).toFixed(0)}% 100%)` }));
const STREAKS = spray(40, 63, 0.55, (_, a) => ({ '--a': `${((a * 180) / Math.PI).toFixed(1)}deg` }));
const PETALS = spray(30, 1213, 1.5, (rnd) => ({ left: `${(rnd() * 130).toFixed(0)}%`, '--drop': `${(1.7 + rnd() * 1.4).toFixed(2)}s` }));

// звуки из манги нарисованы штрихами: шрифта с японскими знаками у игроков может не быть
const GO = 'M12 24H76V84M8 82H80M86 4L97 19M103 0L114 15', DO = 'M34 4V98M36 42L74 60M66 10L77 25M84 4L95 19', N = 'M10 18L38 36M8 92C46 88 74 62 88 22';
const Kana = ({ d, box }: { d: string; box: string }) => <svg viewBox={box} aria-hidden="true"><path d={d} /><path d={d} /></svg>;

/** Лазеры из глаз. Место задаёт useEyes; пока глаза не нашлись, светят оттуда, где они обычно у лица по центру кадра */
const Lasers = () => <span className="win-eyes"><i /><i /><b /><b /></span>;

/** Сорванный куш. Взгляд, рваные кадры, накопление силы, удар катаны разрубает экран, из разреза вылетает «КУШ», а когда барабаны досчитали сумму, помехи срывают его в «ДЖЕКПОТ» и сыплются деньги. Компьютер этого не выдерживает: ошибки, победитель прожигает экран взглядом, взрыв. Без вскрытия времени мало: остаются кадры и удар. Стол в это время трясёт класс is-quaking */
export function BigWin({ name, character, amount, face, quick, leaving }: { name: string; character: string; amount: number; face: ReactNode; quick: boolean; leaving: boolean }) {
  const hit = winHit(quick), jack = winJack(quick);
  const root = useRef<HTMLDivElement>(null);
  useEyes(root, character);
  return (
    <div ref={root} className={`cutin win ${quick ? 'is-quick' : ''} ${leaving ? 'is-leaving' : ''}`} aria-hidden="true">
      <div className="win-show">
        <div className="combo-focus">
          {[FOCUS_FAR, FOCUS_NEAR].map((d) => <svg key={d.length} viewBox="-1000 -1000 2000 2000" preserveAspectRatio="xMidYMid slice"><path d={d} /></svg>)}
        </div>
        <div className="win-beams"><i /><i /><i /><i /></div>
        <svg className="win-bolts" viewBox="-1000 -1000 2000 2000" preserveAspectRatio="xMidYMid slice">
          {BOLTS.map((d, i) => <path key={i} d={d} pathLength={1} style={{ '--late': `${(i % 6) * 0.31}s` } as CSSProperties} />)}
        </svg>
        {[0, 0.16, 0.34, jack / 1000, jack / 1000 + 0.18].map((late) => <i key={late} className="win-ring" style={{ '--late': `${late}s` } as CSSProperties} />)}
        <div className="win-shards">{SHARDS.map((style, i) => <i key={i} style={style} />)}</div>
        <div className="win-sparks">{SPARKS.map((style, i) => <i key={i} className={i % 4 === 1 || i % 4 === 2 ? 'is-red' : undefined} style={style}><Suit suit={'shdc'[i % 4]} /></i>)}</div>
        <div className="win-don"><Kana d={DO} box="-6 -10 112 122" /><Kana d={N} box="-6 -10 112 122" /></div>
        <MoneyRain hit={hit} jack={hit + jack} />
        <div className="win-text">
          <div className="win-title">
            <strong className="win-kush" data-word="КУШ">{[...'КУШ'].map((c, i) => <i key={c} style={{ '--late': `${i * 0.15}s` } as CSSProperties}>{c}</i>)}</strong>
            <strong className="win-jack" data-word="ДЖЕКПОТ">{[...'ДЖЕКПОТ'].map((c, i) => <i key={i} style={{ '--late': `${i * 0.05}s` } as CSSProperties}>{c}</i>)}<span className="win-ghost">ДЖЕКПОТ</span><span className="win-ghost is-pink">ДЖЕКПОТ</span></strong>
          </div>
          <b>+<SlotSum sum={amount} /></b>
          <span>{name}</span>
        </div>
        <div className="win-petals">{PETALS.map((style, i) => <i key={i} style={style} />)}</div>

        <i className="win-half" /><i className="win-half is-low" />
        {!quick && (
          <>
            <div className="win-charge">
              <div className="win-streaks">{STREAKS.map((style, i) => <i key={i} style={style} />)}</div>
              <svg className="win-aura" viewBox="-800 -800 1600 1600">{AURAS.map((d) => <path key={d.length} d={d} />)}</svg>
              <div className="win-orb"><div>{face}</div></div>
              <Lasers />
              {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="win-go"><Kana d={GO} box="-4 -10 128 108" /></div>)}
            </div>
            <div className="win-slit"><div>{face}</div><i className="win-glint" /></div>
          </>
        )}
        <div className="win-panels">{[0, 1, 2].map((i) => <div key={i} className="win-panel"><div>{face}</div></div>)}</div>
        <i className="win-slash" />
        <div className="win-bulbs"><i /><i /><i /><i /></div>
        <i className="win-gleam" />
        <Glitch />
        <Overload />
        <div className="win-final"><div className="win-orb"><div>{face}</div></div><Lasers /></div>
        <div className="win-scan" />
        <i className="win-negative" />
      </div>
      <Blast boom={hit + winBoom(quick)} />
      <i className="win-flare" />
    </div>
  );
}
