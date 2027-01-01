import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { COMBO_MS, type Card } from '../shared/types';
import { CardView } from './components';
import { Suit } from './icons';
import { FOCUS_FAR, FOCUS_NEAR, random, WEAK_MS } from './scenes';
import high from './art/combo/high.webp';
import pairGirls from './art/combo/pair-girls.webp';
import pairDevils from './art/combo/pair-devils.webp';
import setBoys from './art/combo/set-boys.webp';
import setGirls from './art/combo/set-girls.webp';
import setXmas from './art/combo/set-xmas.webp';
import straight from './art/combo/straight.webp';
import flushRed from './art/combo/flush-red.webp';
import flushWind from './art/combo/flush-wind.webp';
import full from './art/combo/full.webp';
import quadsEsper from './art/combo/quads-esper.webp';
import quadsFour from './art/combo/quads-four.webp';
import straightFlush from './art/combo/straight-flush.webp';
import royal from './art/combo/royal.webp';

// Сцена на весь экран к каждой комбинации: своя картинка и своё движение. Стили в combo.css, у каждой сцены свой раздел.
// Чтобы заменить картинку, положи новую с прозрачным фоном в art/combo под тем же именем.

/** Картинки: [файл, ширина к высоте] */
const ART = {
  high: [high, 0.435], 'pair-girls': [pairGirls, 1.449], 'pair-devils': [pairDevils, 1.303], 'set-boys': [setBoys, 1.366], 'set-girls': [setGirls, 0.729], 'set-xmas': [setXmas, 0.5625],
  straight: [straight, 0.699], 'flush-red': [flushRed, 1.543], 'flush-wind': [flushWind, 1.171], full: [full, 0.65], 'quads-esper': [quadsEsper, 0.655],
  'quads-four': [quadsFour, 0.555], 'straight-flush': [straightFlush, 1.018], royal: [royal, 1.76],
} satisfies Record<string, [string, number]>;
type ArtId = keyof typeof ART;
export type SceneId = ArtId | 'two-pair';

/** Надпись по строкам и сцены. Если сцен несколько, они чередуются от раздачи к раздаче, у всех за столом одинаково */
const COMBOS: Record<number, [string[], SceneId[]]> = {
  0: [['СТАРШАЯ', 'КАРТА'], ['high']],
  1: [['ПАРА'], ['pair-girls', 'pair-devils']],
  2: [['ДВЕ', 'ПАРЫ'], ['two-pair']],
  3: [['СЕТ'], ['set-boys', 'set-girls', 'set-xmas']],
  4: [['СТРИТ'], ['straight']],
  5: [['ФЛЕШ'], ['flush-red', 'flush-wind']],
  6: [['ФУЛЛ-', 'ХАУС'], ['full']],
  7: [['КАРЕ'], ['quads-esper', 'quads-four']],
  8: [['СТРИТ-', 'ФЛЕШ'], ['straight-flush']],
  9: [['РОЯЛ-', 'ФЛЕШ'], ['royal']],
};

const kept: HTMLImageElement[] = [];
/** Догружает картинки заранее, чтобы сцена не началась с пустого места */
export function loadArt() {
  if (!kept.length) for (const [src] of Object.values(ART)) { const i = new Image(); i.src = src; kept.push(i); }
}

const RANKS = '23456789TJQKA';
/** Карты для слабых рук: сервер присылает их только начиная с сета */
export function weakCards(rank: number, hand: (Card | null)[]): Card[] {
  const cards = hand.filter((c): c is Card => !!c).sort((a, b) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]));
  return rank === 0 ? cards.slice(0, 1) : cards.filter((c) => cards.filter((x) => x[0] === c[0]).length === 2).slice(0, rank * 2);
}

const css = (style: Record<string, string | number>) => style as CSSProperties;
const many = (count: number, seed: number, make: (rnd: () => number, i: number) => Record<string, string | number>) => {
  const rnd = random(seed);
  return Array.from({ length: count }, (_, i) => css(make(rnd, i)));
};
const Bits = ({ of, className, children }: { of: CSSProperties[]; className: string; children?: ReactNode }) => <div className={className}>{of.map((style, i) => <i key={i} style={style}>{children}</i>)}</div>;
const Art = ({ id, className }: { id: ArtId; className?: string }) => <img className={`c-art ${className ?? ''}`} src={ART[id][0]} alt="" draggable={false} />;
/** Рамка ровно по картинке: внутри неё части, облачка и ореолы стоят в процентах от картинки */
const Box = ({ id, className, children }: { id: ArtId; className?: string; children?: ReactNode }) => <div className={`c-box ${className ?? ''}`} style={css({ '--ar': ART[id][1] })}>{children ?? <Art id={id} />}</div>;

const PETALS = many(22, 1213, (r) => ({ left: `${r() * 110}%`, '--s': 0.6 + r(), '--late': `${-r() * 3}s`, '--drop': `${2.2 + r() * 1.6}s` }));
const HEARTS = many(9, 88, (r, i) => ({ '--x': `${((i - 4) / 4) * 23 + r() * 5}vmin`, '--y': `${-16 - r() * 26}vmin`, '--s': 0.6 + r() * 1.1, '--turn': `${r() * 50 - 25}deg`, '--late': `${r() * 0.15}s` }));
// «ХА» вокруг голов
const HA = [[7, 6, 1.25], [45, -3, 1], [90, 2, 1.2], [5, 24, 0.9], [49, 15, 1.5], [93, 22, 0.8], [4, 41, 1.1], [58, 30, 0.8]].map(([x, y, s], i) => css({ left: `${x}%`, top: `${y}%`, '--s': s, '--late': `${0.42 + i * 0.13}s`, '--turn': `${(i % 2 ? 1 : -1) * (6 + i * 2)}deg` }));
const DRIFT = many(18, 311, (r) => ({ left: `${r() * 100}%`, top: `${r() * 100}%`, '--s': 0.5 + r() ** 2 * 2, '--turn': `${r() * 90 - 45}deg`, '--late': `${-r() * 4}s` }));
const GALE = many(30, 2718, (r) => ({ top: `${r() * 100}%`, '--s': 0.4 + r() ** 2 * 1.9, '--turn': `${r() * 360}deg`, '--late': `${-r() * 1.4}s`, '--drop': `${0.6 + r() * 0.8}s` }));
const ROCKS = many(20, 640, (r) => ({ left: `${r() * 100}%`, '--s': 0.5 + r() ** 2 * 2.6, '--turn': `${r() * 300 - 150}deg`, '--late': `${-r() * 3}s`, '--drop': `${2 + r() * 2}s`, clipPath: `polygon(${r() * 40}% 0, 100% ${20 + r() * 40}%, ${60 + r() * 40}% 100%, 0 ${50 + r() * 40}%)` }));
const SPARKS = many(24, 58, (r, i) => { const a = ((i + r() * 0.8) / 24) * Math.PI * 2; return { '--x': Math.cos(a).toFixed(3), '--y': Math.sin(a).toFixed(3), '--s': 0.6 + r() * 1.2, '--turn': `${r() * 240 - 120}deg`, '--late': `${-r() * 1.4}s` }; });
const SNOW = many(34, 1225, (r) => ({ left: `${r() * 104}%`, '--s': 0.5 + r() ** 2 * 1.5, '--late': `${-r() * 5}s`, '--drop': `${3 + r() * 3}s` }));
const BULBS = many(12, 7, (_, i) => ({ '--i': i }));
const EMBERS = many(26, 1999, (r) => ({ left: `${r() * 66}%`, '--s': 0.4 + r() ** 2 * 1.5, '--turn': `${r() * 300 - 150}deg`, '--late': `${-r() * 3}s`, '--drop': `${1.3 + r() * 1.7}s` }));

const STARS = many(40, 714, (r) => ({ left: `${r() * 100}%`, top: `${r() * 82}%`, '--s': 0.5 + r() ** 2 * 1.3 }));
const GLITTER = many(34, 505, (r) => ({ left: `${r() * 100}%`, top: `${r() * 70 - 8}%`, '--s': 0.5 + r() ** 2 * 1.3, '--late': `${r() * 1.3}s`, '--drop': `${1.1 + r() * 0.9}s` }));
const SALUTE = [[45, 15, 1, '#ff6a55'], [93, 74, 1.1, '#66d6ff'], [57, 9, 0.8, '#c9a2ff'], [47, 80, 0.9, '#ffd257'], [97, 42, 0.8, '#9be870'], [72, 92, 0.8, '#ff6a55']].map(([x, y, s, tint], i) => css({ left: `${x}%`, top: `${y}%`, '--s': s, '--tint': tint, '--late': `${1.6 + i * 0.24}s` }));

/** Искры залпа: лучи из центра, к концу их тянет вниз */
const rays = (count: number, seed: number, reach: number, droop: number) => {
  const rnd = random(seed);
  return Array.from({ length: count }, (_, i) => {
    const a = ((i + rnd() * 0.6) / count) * Math.PI * 2, r = reach * (0.82 + rnd() * 0.18), x = Math.cos(a) * r, y = Math.sin(a) * r;
    return `M0 0Q${(x * 0.6).toFixed()} ${(y * 0.6).toFixed()} ${x.toFixed()} ${(y + droop).toFixed()}`;
  }).join('');
};
const BLOOM = [rays(26, 41, 480, 40), rays(15, 907, 290, 25)], WILLOW = [rays(46, 1717, 470, 130), rays(26, 303, 300, 90)];
const Firework = ({ of = BLOOM, className, style }: { of?: string[]; className?: string; style?: CSSProperties }) => <svg className={`c-burst ${className ?? ''}`} style={style} viewBox="-500 -500 1000 1000">{of.map((d) => <path key={d.length} d={d} />)}</svg>;

/** Колесо с восемью рукоятями за спиной чудовища */
const Wheel = () => (
  <svg className="c-wheel" viewBox="-500 -500 1000 1000">
    <circle r="330" /><circle r="250" /><circle r="70" />
    {Array.from({ length: 8 }, (_, i) => <g key={i} transform={`rotate(${i * 45})`}><path d="M0 -70V-420" /><circle className="is-knob" cy="-445" r="34" /></g>)}
  </svg>
);

const SCENES: Record<SceneId, (suit: string) => ReactNode> = {
  high: () => <Box id="high"><Art id="high" /><span className="c-think"><i /><i /><i /></span></Box>,
  'pair-girls': () => (
    <>
      <Bits of={PETALS} className="c-petals" />
      <Box id="pair-girls"><Art id="pair-girls" className="is-a" /><Art id="pair-girls" className="is-b" /><Bits of={HEARTS} className="c-hearts"><Suit suit="h" /></Bits></Box>
    </>
  ),
  'pair-devils': () => <Box id="pair-devils"><Art id="pair-devils" /><Bits of={HA} className="c-ha">ХА</Bits></Box>,
  'two-pair': () => (
    <>
      <div className="c-half is-a"><Box id="pair-devils" /></div>
      <div className="c-half is-b"><Box id="pair-girls" /></div>
    </>
  ),
  'set-boys': () => (
    <>
      <div className="c-thirds"><i /><i /><i /></div>
      <Box id="set-boys"><Art id="set-boys" className="is-a" /><Art id="set-boys" className="is-b" /><Art id="set-boys" className="is-c" /></Box>
    </>
  ),
  'set-girls': () => <Box id="set-girls"><span className="c-shots">{[0, 1, 2].map((i) => <i key={i}><b style={{ backgroundImage: `url(${ART['set-girls'][0]})` }} /></i>)}</span><Art id="set-girls" /></Box>,
  'set-xmas': () => (
    <>
      <div className="c-pane"><Art id="set-xmas" /></div>
      <Bits of={BULBS} className="c-garland" />
      <Bits of={SNOW} className="c-snow" />
    </>
  ),
  straight: () => (
    <>
      <Bits of={STARS} className="c-stars" />
      {SALUTE.map((style, i) => <Firework key={i} className="is-far" style={style} />)}
      <Firework of={WILLOW} className="is-willow" />
      <Box id="straight"><Art id="straight" /><i className="c-lit" style={{ maskImage: `url(${ART.straight[0]})` }} /></Box>
      <Bits of={GLITTER} className="c-glitter" />
    </>
  ),
  'flush-red': (suit) => {
    const mask = { maskImage: `url(${ART['flush-red'][0]})` };
    return (
      <>
        <Bits of={DRIFT} className="c-drift"><Suit suit={suit} /></Bits>
        <i className="c-sweep" />
        <Box id="flush-red"><i className="c-ghost" style={mask} /><i className="c-ghost" style={mask} /><Art id="flush-red" /></Box>
      </>
    );
  },
  'flush-wind': (suit) => (
    <>
      <i className="c-sun" />
      <div className="c-clouds"><i /><i /><i /><i /></div>
      <Box id="flush-wind"><Art id="flush-wind" /><i className="c-shade" style={{ maskImage: `url(${ART['flush-wind'][0]})` }} /></Box>
      <Bits of={GALE} className="c-gale"><Suit suit={suit} /></Bits>
    </>
  ),
  full: () => (
    <>
      <div className="c-frame"><div>
        <i className="c-dots" />
        <svg className="c-needles" viewBox="-1000 -1000 2000 2000" preserveAspectRatio="xMidYMid slice"><path d={FOCUS_FAR} /><path d={FOCUS_NEAR} /></svg>
        <Box id="full"><i className="c-hair" /><Art id="full" className="is-body" /><Art id="full" className="is-bubble" /></Box>
      </div></div>
      <i className="c-bars" /><i className="c-bars is-b" />
      <i className="c-lid" /><i className="c-lid is-b" />
    </>
  ),
  'quads-esper': () => <><Bits of={ROCKS} className="c-rocks" /><Box id="quads-esper"><span className="c-rings"><i /><i /><i /></span><Art id="quads-esper" /></Box></>,
  'quads-four': () => <div className="c-box c-duo">{['is-up', 'is-down', 'is-down is-twin', 'is-up is-twin'].map((c) => <Art key={c} id="quads-four" className={c} />)}</div>,
  'straight-flush': (suit) => <><Box id="straight-flush"><i className="c-beam" /><Bits of={SPARKS} className="c-sparks"><Suit suit={suit} /></Bits><Art id="straight-flush" className="is-body" /><Art id="straight-flush" className="is-halo" /></Box></>,
  royal: () => (
    <>
      <i className="c-paper" />
      <svg className="c-needles" viewBox="-1000 -1000 2000 2000" preserveAspectRatio="xMidYMid slice"><path d={FOCUS_FAR} /><path d={FOCUS_NEAR} /></svg>
      <Box id="royal" className="c-hub"><Wheel /><span className="c-ticks">{[0, 1, 2, 3, 4].map((i) => <i key={i} style={css({ '--i': i })} />)}</span></Box>
      <Bits of={EMBERS} className="c-embers" />
      <Box id="royal" />
    </>
  ),
};

/** Какая сцена будет в этой раздаче */
export const sceneOf = (rank: number, handNo: number): SceneId => COMBOS[rank][1][handNo % COMBOS[rank][1].length];

export function Combo({ rank, scene, cards, names, face, leaving }: { rank: number; scene: SceneId; cards: Card[]; names: string; face: ReactNode; leaving: boolean }) {
  const lines = COMBOS[rank][0], suit = cards[0]?.[1] ?? 's';
  const art = useMemo(() => SCENES[scene](suit), [scene, suit]);
  const vars = css({ '--ms': `${COMBO_MS[rank] ?? WEAK_MS}ms`, '--letters': Math.max(...lines.map((l) => l.length)), '--count': Math.max(cards.length, 1), '--suit': suit === 'h' || suit === 'd' ? 'var(--red-ink)' : 'var(--black)' });
  return (
    <div className={`cutin combo c-${scene} ${leaving ? 'is-leaving' : ''}`} style={vars} aria-hidden="true">
      <div className="c-shake">
        <div className="c-back" />
        {art}
        <div className="c-text">
          <strong>{lines.map((l) => <b key={l}>{l}</b>)}</strong>
          <div className="c-cards">{cards.map((c, i) => <div key={c} className={rank === 6 && i > 2 ? 'is-pair' : undefined} style={css({ '--i': i, '--mid': i - (cards.length - 1) / 2 })}>{scene === 'straight' && <><i className="c-trail" /><Firework /></>}<CardView card={c} /></div>)}</div>
          <div className="c-who"><div>{face}</div><span>{names}</span></div>
        </div>
      </div>
    </div>
  );
}
