import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { COMBO_MS, comboIndex, type Card } from '../shared/types';
import { CardView } from './components';
import { Suit } from './icons';
import { FOCUS_FAR, FOCUS_NEAR, random } from './scenes';
import highSaber from './art/combo/high-saber.webp';
import saberDash from './art/combo/saber-dash.webp';
import saberBlade from './art/combo/saber-blade.webp';
import saberFx from './art/combo/saber-fx.webp';
import makima from './art/combo/makima.webp';
import makimaCard from './art/combo/makima-card.webp';
import makimaFlake from './art/combo/makima-flake.webp';
import makimaGold from './art/combo/makima-gold.webp';
import makimaRingA from './art/combo/makima-ring-a.webp';
import makimaRingB from './art/combo/makima-ring-b.webp';
import makimaRingC from './art/combo/makima-ring-c.webp';
import setGirl from './art/combo/set-girl.webp';
import setIris from './art/combo/set-iris.webp';
import setGlass from './art/combo/set-glass.webp';
import setNear from './art/combo/set-near.webp';
import setLume from './art/combo/set-lume.webp';
import setFade from './art/combo/set-fade.webp';
import setWord from './art/combo/set-word.webp';
import setSlab from './art/combo/set-slab.webp';
import setCrackA from './art/combo/set-crack-a.webp';
import setCrackB from './art/combo/set-crack-b.webp';
import setCrackC from './art/combo/set-crack-c.webp';
import gil from './art/combo/gil.webp';
import gilDark from './art/combo/gil-dark.webp';
import gilGlow from './art/combo/gil-glow.webp';
import gate from './art/combo/gate.webp';
import gateRing from './art/combo/gate-ring.webp';
import gateRings from './art/combo/gate-rings.webp';
import chain from './art/combo/chain.webp';
import chainTip from './art/combo/chain-tip.webp';
import strit from './art/combo/strit.webp';
import goldGlow from './art/combo/gold-glow.webp';
import goldStar from './art/combo/gold-star.webp';
import goldHoop from './art/combo/gold-hoop.webp';
import goldRub from './art/combo/gold-rub.webp';
import gilHand from './art/combo/gil-hand.webp';
import sukuna from './art/combo/sukuna.webp';
import sukunaBlades from './art/combo/sukuna-blades.webp';
import sukunaMarks from './art/combo/sukuna-marks.webp';
import sukunaPaint from './art/combo/sukuna-paint.webp';
import twoEyes from './art/combo/two-eyes.webp';
import eyes from './art/combo/eyes.webp';
import tears from './art/combo/tears.webp';
import full from './art/combo/full.webp';
import lilies from './art/combo/lilies.webp';
import mist from './art/combo/mist.webp';
import petalsFar from './art/combo/petals-far.webp';
import petalsMid from './art/combo/petals-mid.webp';
import petalsNear from './art/combo/petals-near.webp';
import word from './art/combo/word.webp';
import wordDrips from './art/combo/word-drips.webp';
import wordRun from './art/combo/word-run.webp';
import wordSoft from './art/combo/word-soft.webp';
import wordRunSoft from './art/combo/word-run-soft.webp';
import moon from './art/combo/moon.webp';
import veil from './art/combo/veil.webp';
import twoEsper from './art/combo/two-esper.webp';
import esperLick from './art/combo/esper-lick.webp';
import esperDark from './art/combo/esper-dark.webp';
import flameA from './art/combo/flame-a.webp';
import flameB from './art/combo/flame-b.webp';
import stones from './art/combo/stones.webp';
import esperGlow from './art/combo/esper-glow.webp';
import quadsLounge from './art/combo/quads-lounge.webp';
import straightFlush from './art/combo/straight-flush.webp';
import royal from './art/combo/royal.webp';
import crown from './art/combo/crown.webp';
import feathers from './art/combo/feathers.webp';
import wheel from './art/combo/wheel.webp';

// Сцена на весь экран к каждой комбинации: своя картинка и своё движение. Стили в combo.css, у каждой сцены свой раздел.
// Чтобы заменить картинку, положи новую с прозрачным фоном в art/combo под тем же именем.

/** Картинки: [файл, ширина к высоте] */
const ART = {
  'high-saber': [highSaber, 1.1983], 'pair-makima': [makima, 1.7778], 'set-glass': [setGirl, 0.7727],
  straight: [gil, 1.7778], 'flush-slash': [sukuna, 1.7778], 'two-eyes': [twoEyes, 1.7778], tears: [tears, 1.7778], full: [full, 1.7778], 'two-esper': [twoEsper, 0.6644], 'esper-dark': [esperDark, 0.6644],
  'quads-lounge': [quadsLounge, 1.8011], 'straight-flush': [straightFlush, 1.4183], royal: [royal, 1.7778],
} satisfies Record<string, [string, number]>;
type ArtId = keyof typeof ART;
export type SceneId = Exclude<ArtId, 'tears' | 'esper-dark'>;

/** Надпись по строкам и сцены. Если сцен несколько, они чередуются от раздачи к раздаче, у всех за столом одинаково */
const COMBOS: Record<number, [string[], SceneId[]]> = {
  0: [['СТАРШАЯ', 'КАРТА'], ['high-saber']],
  1: [['ПАРА'], ['pair-makima']],
  2: [['ДВЕ', 'ПАРЫ'], ['two-eyes', 'two-esper']],
  3: [['СЕТ'], ['set-glass']],
  4: [['СТРИТ'], ['straight']],
  5: [['ФЛЕШ'], ['flush-slash']],
  6: [['ФУЛЛ-', 'ХАУС'], ['full']],
  7: [['КАРЕ'], ['quads-lounge']],
  8: [['СТРИТ-', 'ФЛЕШ'], ['straight-flush']],
  9: [['РОЯЛ-', 'ФЛЕШ'], ['royal']],
};

const kept: HTMLImageElement[] = [];
/** На каком моменте сцена стоит, пока ждёт показа: к нему видно почти всё */
const WARM_MS = 620;
/** Догружает картинки заранее, чтобы сцена не началась с пустого места */
export function loadArt() {
  if (!kept.length) for (const src of [...Object.values(ART).map(([file]) => file), gilDark, gilGlow, gate, gateRing, gateRings, chain, chainTip, strit, goldGlow, goldStar, goldHoop, goldRub, gilHand, makimaCard, makimaFlake, makimaGold, makimaRingA, makimaRingB, makimaRingC, setIris, setGlass, setNear, setLume, setFade, setWord, setSlab, setCrackA, setCrackB, setCrackC, saberDash, saberBlade, saberFx, sukunaBlades, sukunaMarks, sukunaPaint, crown, eyes, feathers, wheel, lilies, mist, petalsFar, petalsMid, petalsNear, moon, veil, word, wordDrips, wordRun, wordSoft, wordRunSoft, flameA, flameB, stones, esperGlow, esperLick]) { const i = new Image(); i.src = src; kept.push(i); }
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

/** Золотая пыль над клинком, её несёт вперёд и вверх */
const GOLD = many(26, 2307, (r) => ({ left: `${30 + r() * 72}%`, top: `${3 + r() * 80}%`, '--s': 0.5 + r() ** 2 * 1.3, '--late': `${-r() * 4}s`, '--drop': `${2.6 + r() * 2}s` }));

// «ХА» вокруг голов
const SPARKS = many(24, 58, (r, i) => { const a = ((i + r() * 0.8) / 24) * Math.PI * 2; return { '--x': Math.cos(a).toFixed(3), '--y': Math.sin(a).toFixed(3), '--s': 0.6 + r() * 1.2, '--turn': `${r() * 240 - 120}deg`, '--late': `${-r() * 1.4}s` }; });
const MOTES = many(26, 4077, (r) => ({ left: `${r() * 100}%`, '--s': 0.5 + r() ** 2 * 1.4, '--late': `${-r() * 4}s`, '--drop': `${2.4 + r() * 2.2}s` }));

const GLITTER = many(34, 505, (r) => ({ left: `${r() * 100}%`, top: `${r() * 70 - 8}%`, '--s': 0.5 + r() ** 2 * 1.3, '--late': `${r() * 1.3}s`, '--drop': `${1.1 + r() * 0.9}s` }));

/** Края главного разреза: чуть вогнутые, у концов экрана он уже. Точки: доля длины и насколько там отходит край (в долях --belly) */
const RIM = Array.from({ length: 25 }, (_, i) => [(i / 24) * 100, 1 - (i / 12 - 1) ** 2]);
const rim = (up: boolean, deep: string) => `polygon(${[...RIM.map(([x, k]) => `${x.toFixed(2)}% calc(${up ? '100% -' : '0% +'} var(--belly) * ${k.toFixed(3)})`), ...[...RIM].reverse().map(([x, k]) => (deep ? `${x.toFixed(2)}% calc(${up ? `100% - ${deep} -` : `${deep} +`} var(--belly) * ${k.toFixed(3)})` : '')).filter(Boolean), ...(deep ? [] : up ? ['100% 0%', '0% 0%'] : ['100% 100%', '0% 100%'])].join(',')})`;
/** Шквал: серии длинных тонких разрезов. [когда, с; где середина серии, в vw и vh от середины главного разреза; наклон; сколько разрезов; длина самых длинных в vmin]; wide — насколько серия разбросана, в долях этой длины.
    Две трети серии идут по наклону, остальные поперёк: получаются перекрестья. Между разрезами 0,012 с. Ряды рисунка 0–2 белые, 3–4 раскалённые: за спиной их больше, так видна глубина */
const flurry = (seed: number, list: number[][], wide = 0.3, far = 0) => { const r = random(seed), near = () => r() + r() - 1; return list.flatMap(([at, x, y, turn, count, size]) => Array.from({ length: count }, (_, k) => css({ '--late': `${(at + k * 0.012).toFixed(3)}s`, '--x': `calc(${x}vw + ${(near() * size * wide).toFixed(1)}vmin)`, '--y': `calc(${y}vh + ${(near() * size * wide).toFixed(1)}vmin)`, '--turn': `${(turn + near() * 16 + (k % 3 === 2 ? 78 + near() * 24 : 0) + (r() < 0.5 ? 180 : 0)).toFixed()}deg`, '--long': `${(size * (k ? 0.5 + r() ** 1.4 * 0.5 : 1)).toFixed(1)}vmin`, '--row': r() < far ? 3 + Math.floor(r() * 2) : Math.floor(r() * 3), '--flip': r() < 0.5 ? 1 : -1 }))); };
/** За его спиной и перед ним. Последние серии сходятся на нём: сеть, после которой идёт негативный кадр */
const CUTS_BACK = flurry(77, [[0.45, -12, 0, 56, 4, 84], [0.6, 14, 4, -50, 5, 90], [0.7, -18, 18, 30, 4, 78], [0.77, 12, -6, 64, 5, 92], [0.86, -12, 6, -56, 5, 96], [0.94, 20, 14, 32, 5, 88], [0.99, -18, 0, -34, 6, 96], [1.03, 8, 4, 50, 7, 118], [1.06, -6, 10, -44, 7, 124], [1.09, 0, 2, 74, 6, 110]], 0.3, 0.55);
const CUTS = flurry(41, [[0.52, 24, 26, -28, 3, 52], [0.67, -26, 30, 46, 3, 58], [0.83, 26, 32, -60, 3, 58], [0.97, -28, 22, -22, 4, 66], [1.02, 22, 26, 56, 4, 68], [1.07, -14, 34, 24, 4, 78], [1.09, 18, 16, -42, 5, 84], [1.9, -31, -12, 58, 4, 44], [1.96, -25, -6, -34, 3, 36], [2.32, 29, 8, -58, 4, 44], [2.38, 35, 10, 30, 3, 36], [2.84, -30, 10, 46, 4, 42], [2.9, -24, 18, -40, 3, 36]]);
/** Разрезы по картам: главный идёт по наклону, из которого карта разворачивается, остальные поперёк */
const CARD_CUTS = [46, -38, 68, -54, -9].map((turn, i) => flurry(900 + i, [[0.42 + i * 0.16, 0, 0, turn, 1, 92 + i * 7], [0.432 + i * 0.16, 0, 0, turn + 74, 2 + (i >> 1), 62]], 0.05));
/** Срезы: разрез проходит по карте, и от неё отлетает кусок. [номер карты; когда, с; линия среза от точки до точки, в высотах карты (сама карта 0,7 × 1); куда улетит кусок, в тех же высотах, и во сколько раз станет крупнее: больше 1 — летит к зрителю; на сколько повернётся; длина разреза в vmin; если кусок распался надвое, наклон второй линии]
    Значение карты не задето ни одним, масть только с краю: комбинация должна читаться */
type Spot = [number, number];
const SLICES: [number, number, Spot, Spot, [number, number, number], number, number, number?][] = [
  [0, 0.99, [0.37, 0], [0.7, 0.31], [-0.7, -0.75, 0.9], 64, 74, 100], [1, 1.06, [0, 0.6], [0.27, 1], [-1.55, 0.42, 1.5], -96, 70], [2, 1.1, [0.54, 0], [0.7, 0.25], [0.95, -0.8, 1], 110, 78],
  [1, 1.92, [0.4, 0], [0.7, 0.4], [-0.2, -1.05, 1.2], 84, 56, 130], [3, 1.97, [0.42, 0], [0.7, 0.22], [0.75, -1.15, 1.15], -74, 52], [4, 2.02, [0.46, 1], [0.7, 0.66], [1.5, 0.22, 1.35], 88, 58, 40],
  [0, 2.34, [0, 0.66], [0.3, 1], [-1.3, 0.02, 1], -70, 54], [4, 2.4, [0.38, 0], [0.7, 0.36], [1.15, -0.72, 1.6], 96, 56],
  [2, 2.86, [0.44, 0], [0.7, 0.52], [0.4, -1, 1], -58, 58, 150], [3, 2.92, [0.5, 1], [0.7, 0.7], [0.85, 0.5, 1.15], 76, 52],
];
/** Часть многоугольника по одну сторону от линии a–b: keep — та, где середина карты. Кусок заходит за линию на волос, чтобы до разреза не было видно шва */
const half = (poly: Spot[], a: Spot, b: Spot, mid: Spot, keep: boolean): Spot[] => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), raw = (p: Spot) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len, side = Math.sign(raw(mid)) * (keep ? 1 : -1), far = (p: Spot) => raw(p) * side + (keep ? 0 : 0.014);
  return poly.flatMap((p, i) => { const q = poly[(i + 1) % poly.length], [d, e] = [far(p), far(q)], k = d / (d - e); return [...(d >= 0 ? [p] : []), ...(d * e < 0 ? [[p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k] as Spot] : [])]; });
};
const rect = (l: number, t: number, r: number, b: number): Spot[] => [[l, t], [r, t], [r, b], [l, b]];
const shape = (poly: Spot[]) => `polygon(${poly.map(([x, y]) => `${((x / 0.7) * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`).join(',')})`;
/** Раскалённый край среза от точки до точки */
const seam = (a: Spot, b: Spot, at: number) => css({ left: `${((a[0] / 0.7) * 100).toFixed(1)}%`, top: `${(a[1] * 100).toFixed(1)}%`, '--long': Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(3), '--turn': `${((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI).toFixed(1)}deg`, '--late': `${at}s` });
/** Для каждой из пяти карт: что от неё осталось и что отлетело, по порядку разрезов */
const SLICED = Array.from({ length: 5 }, (_, i) => {
  const core: Spot = [0.35, 0.5]; let rest = rect(-0.3, -0.3, 1, 1.3);
  const cuts = SLICES.filter((cut) => cut[0] === i).map(([, late, a, b, fly, spin, , split]) => {
    const at = late + 0.035, off = half(rest, a, b, core, false), heart = (poly: Spot[]) => { const seen = rect(0, 0, 0.7, 1).reduce((p, f, n, all) => half(p, f, all[(n + 1) % 4], core, true), poly); return [0, 1].map((k) => seen.reduce((s, p) => s + p[k], 0) / seen.length) as Spot; };
    rest = half(rest, a, b, core, true);
    const mid = heart(off), turn = ((split ?? 0) * Math.PI) / 180, to: Spot = [mid[0] + Math.cos(turn), mid[1] + Math.sin(turn)], cross = ((mid[0] - a[0]) * (to[1] - mid[1]) - (mid[1] - a[1]) * (to[0] - mid[0])) / ((b[0] - a[0]) * (to[1] - mid[1]) - (b[1] - a[1]) * (to[0] - mid[0])), x: Spot = [a[0] + (b[0] - a[0]) * cross, a[1] + (b[1] - a[1]) * cross];
    const parts: [Spot[], Spot, Spot][] = split ? [[half(off, mid, to, a, true), a, x], [half(off, mid, to, a, false), x, b]] : [[off, a, b]];
    return { at, edge: seam(a, b, at), chips: parts.map(([poly, f, g], k) => { const c = heart(poly), away = split ? 1.5 : 0; return { clip: shape(poly), edge: seam(f, g, at), style: css({ '--late': `${at}s`, '--x': (fly[0] + (c[0] - mid[0]) * away * 2 + (k ? 0.07 : 0)).toFixed(3), '--y': (fly[1] + (c[1] - mid[1]) * away * 2).toFixed(3), '--grow': fly[2], '--spin': `${k ? -spin * 0.7 : spin}deg`, transformOrigin: `${((c[0] / 0.7) * 100).toFixed(1)}% ${(c[1] * 100).toFixed(1)}%` }) }; }) };
  });
  return { rest: shape(rest), cuts };
});
/** Карта, от которой по ходу сцены отлетают куски. До своего разреза куски стоят на месте, и карта выглядит целой. От удара вздрагивает всё, что осталось, поэтому остаток вложен сам в себя */
const Sliced = ({ card, i }: { card: Card; i: number }) => SLICED[i].cuts.reduceRight<ReactNode>((rest, { at, edge, chips }) => (
  <>
    <div className="c-flinch" style={css({ '--late': `${at}s` })}>{rest}<b className="c-seam" style={edge} /></div>
    {chips.map((chip, k) => <div key={k} className="c-chip" style={chip.style}><div style={{ clipPath: chip.clip }}><CardView card={card} /></div><b className="c-seam" style={chip.edge} /></div>)}
  </>
), <div style={{ clipPath: SLICED[i].rest }}><CardView card={card} /></div>);
const Cuts = ({ of }: { of: CSSProperties[] }) => of.map((style, i) => <div key={i} className="c-cut" style={style} />);
/** Рваная чёрная кромка под плащом: на белом негативе видно, что картинка снизу обрезана, кромка это закрывает */
const HEM = (() => { const r = random(64); return `polygon(${Array.from({ length: 57 }, (_, i) => { const x = 8 + i * 1.5; return `${x.toFixed(1)}% ${(50 + (Math.abs(x - 50) / 40) ** 4 * 34 + (i % 2 ? -1 : 1) * r() * 2.6).toFixed(1)}%`; }).join(',')},92% 130%,8% 130%)`; })();
/** Брызги из разреза */
const SPRAY = many(40, 1818, (r, i) => { const a = r() * Math.PI * 2, d = 20 + r() ** 0.7 * 55; return { '--x': `${(Math.cos(a) * d * 1.6).toFixed(1)}vmin`, '--y': `${(Math.sin(a) * d * 0.9).toFixed(1)}vmin`, '--turn': `${((Math.atan2(Math.sin(a) * 0.9, Math.cos(a) * 1.6) * 180) / Math.PI).toFixed()}deg`, '--s': 0.4 + r() ** 2 * 1.5, '--drop': `${0.55 + r() * 0.75}s`, '--tone': i % 4 ? 'var(--hot)' : '#5e060c' }; });
const Door = ({ up }: { up: boolean }) => <div className={`c-door ${up ? '' : 'is-low'}`} style={{ clipPath: rim(up, '') }}><i style={{ clipPath: rim(up, 'var(--edge)') }} /></div>;

/** Веер в стиле ар-деко: лучи через один короче и три дуги */
const FAN = Array.from({ length: 41 }, (_, i) => { const a = Math.PI * (1 + i / 40), at = (r: number) => `${(Math.cos(a) * r).toFixed()} ${(Math.sin(a) * r).toFixed()}`; return `M${at(i % 2 ? 470 : 400)}L${at(i % 2 ? 860 : 1000)}`; }).join('') + [400, 430, 860].map((r) => `M-${r} 0A${r} ${r} 0 0 1 ${r} 0`).join('');

/** Глыбы: [слева в %, сверху в %, размер в vh, какая из восьми в art/combo/stones.webp, задержка]. --x и --y: куда её отбрасывает удар */
const rubble = (list: number[][]) => list.map(([x, y, s, kind, late], i) => css({ left: `${x}%`, top: `${y}%`, '--s': `${s}vh`, '--kx': kind % 4, '--ky': kind >> 2, '--x': `${((x - 50) * 0.3).toFixed(1)}vw`, '--y': `${((y - 48) * 0.24).toFixed(1)}vh`, '--turn': `${(i % 2 ? 1 : -1) * (12 + ((i * 7) % 5) * 7)}deg`, '--late': `${late}s` }));
const RUBBLE_FAR = rubble([[7, 13, 7, 0, 0.18], [24, 5, 4, 5, 0.07], [37, 31, 3.2, 2, 0.2], [63.5, 11, 3.6, 6, 0.12], [81, 7, 5.5, 3, 0.24], [95, 24, 7.5, 1, 0.1], [17, 50, 3.6, 7, 0.03], [89, 52, 4.6, 4, 0.06], [43, 5, 2.6, 1, 0.25], [70, 50, 2.8, 0, 0.16], [2, 58, 5, 6, 0.13], [55, 3, 2.2, 7, 0.18]]);
/** Вихрь вокруг фигуры: [высота в % картинки, радиус в vh, размер в vh, какой камень, где висит до удара (0° справа, 90° за спиной, 270° перед ней), на сколько градусов унесёт, задержка] */
const swirl = (list: number[][]) => list.map(([y, r, s, kind, from, by, late], i) => css({ top: `${y}%`, '--r': `${r}vh`, '--s': `${s}vh`, '--kx': kind % 4, '--ky': kind >> 2, '--from': `${from}deg`, '--to': `${from + by}deg`, '--turn': `${(i % 2 ? 1 : -1) * (25 + ((i * 7) % 5) * 14)}deg`, '--late': `${late}s` }));
const TWIST_STONES = swirl([[48, 52, 9, 3, 12, 430, 0.14], [56, 44, 8, 5, 168, 470, 0.18], [70, 60, 15, 2, 196, 380, 0.01], [72, 64, 16, 0, -18, 370, 0.04], [62, 70, 9, 4, 150, 350, 0.08], [64, 74, 11, 7, 32, 340, 0.12], [40, 62, 7, 1, 60, 390, 0.2], [42, 58, 7, 6, 120, 410, 0.17], [76, 50, 9, 1, 222, 440, 0.06], [78, 54, 8, 6, -44, 420, 0.1]]);

/** Поле ликорисов: [слева в %, размер, какой из кустов, задержка]. Четвёртый куст размыт: он ближе всех */
const bed = (list: number[][]) => list.map(([x, s, kind, late], i) => css({ left: `${x}%`, '--s': s, '--kind': kind, '--late': `${late}s`, '--flip': i % 2 ? -1 : 1 }));
const BED_FAR = bed([[49, 0.66, 2, 0.1], [36, 0.74, 0, 0.18], [62, 0.72, 1, 0.22], [24, 0.8, 1, 0.3], [75, 0.8, 0, 0.34], [11, 0.84, 2, 0.42], [89, 0.84, 2, 0.46]]);
const BED_NEAR = bed([[43, 0.62, 1, 0.24], [56, 0.58, 0, 0.3], [30, 0.72, 2, 0.38], [69, 0.72, 1, 0.42], [17, 0.9, 0, 0.5], [83, 0.92, 2, 0.54], [4, 1.14, 1, 0.6], [97, 1.18, 0, 0.64], [-2, 1.75, 3, 0.7], [103, 1.85, 3, 0.74]]);
/** Капли под кровавым словом, по строке на каждую его половину. Всё в долях кегля: [где слева, сверху, ширина, длина, место на листе word-drips.webp,
    сколько видно до стекания], потом секунды: когда показалась, сколько висит, сколько ползёт */
const DRIPS = [
  [[0.21, 0.838, 0.079, 0.185, 0, 0.1, 1.09, 0, 1.852], [0.481, 0.946, 0.117, 0.535, 0.092, 0.148, 1.183, 0.064, 2.783], [0.615, 0.95, 0.071, 0.115, 0.221, 0.09, 1.187, 0.008, 1.894], [0.894, 0.81, 0.071, 0.094, 0.304, 0.09, 1.067, 0.218, 1.666], [1.275, 0.942, 0.096, 0.415, 0.388, 0.124, 1.18, 0.107, 2.678], [1.458, 0.91, 0.071, 0.085, 0.496, 0.09, 1.153, 0.185, 1.862], [1.927, 0.919, 0.079, 0.165, 0.579, 0.1, 1.16, 0.345, 1.96], [2.24, 0.39, 0.054, 0.244, 0.671, 0.072, 0.705, 0.041, 2.195], [2.346, 0.908, 0.071, 0.104, 0.738, 0.09, 1.151, 0.237, 1.788], [2.438, 0.929, 0.108, 0.594, 0.821, 0.14, 1.169, 0.183, 2.878], [2.688, 0.973, 0.083, 0.354, 0.942, 0.108, 1.207, 0.051, 2.5], [3.094, 0.944, 0.071, 0.135, 1.038, 0.092, 1.182, 0.123, 1.882], [3.179, 0.956, 0.1, 0.475, 1.121, 0.128, 1.192, 0.054, 2.71], [3.473, 0.675, 0.079, 0.335, 1.233, 0.104, 0.951, 0.028, 2.294], [3.631, 0.71, 0.063, 0.054, 1.325, 0.08, 0.981, 0.011, 1.783]],
  [[0.165, 0.944, 0.1, 0.435, 1.4, 0.128, 1.182, 0.033, 2.645], [0.317, 0.919, 0.067, 0.075, 1.512, 0.084, 1.16, 0.073, 1.734], [0.652, 0.927, 0.075, 0.135, 1.592, 0.096, 1.167, 0.237, 1.771], [0.771, 0.938, 0.1, 0.515, 1.679, 0.128, 1.176, 0.25, 2.71], [0.983, 0.925, 0.079, 0.154, 1.792, 0.1, 1.165, 0.108, 1.775], [1.258, 0.854, 0.071, 0.254, 1.883, 0.092, 1.105, 0.008, 2.182], [1.45, 0.946, 0.067, 0.075, 1.967, 0.084, 1.183, 0.226, 1.54], [1.538, 0.938, 0.1, 0.465, 2.046, 0.128, 1.176, 0.058, 2.691], [1.915, 0.933, 0.104, 0.594, 2.158, 0.136, 1.173, 0.223, 2.871], [2.09, 0.894, 0.071, 0.115, 2.275, 0.09, 1.139, 0.35, 1.818], [2.683, 0.915, 0.071, 0.115, 2.358, 0.09, 1.157, 0.007, 1.872], [2.831, 0.946, 0.096, 0.415, 2.442, 0.124, 1.183, 0.108, 2.437], [3.031, 0.898, 0.075, 0.185, 2.55, 0.096, 1.142, 0.232, 2.06]],
].map((half) => half.map(([x, y, w, h, u, bulb, late, hang, fall]) => css({ '--x': x, '--y': y, '--w': w, '--h': h, '--u': u, '--bulb': bulb, '--late': `${late}s`, '--hang': `${hang}s`, '--fall': `${fall}s` })));
const WAFT = many(14, 606, (r) => ({ left: `${r() * 100}%`, top: `${r() * 90 - 10}%`, '--s': 0.6 + r() * 0.9, '--turn': `${r() * 360}deg`, '--late': `${-r() * 6}s` }));

/** Глаза: [где зрачок по ширине и высоте, ширина, наклон века, размер зрачка]. Порядок как в art/combo/eyes.webp, по восемь в ряд, первые 14 дальние.
    Все проценты от картинки. Пять волн идут от краёв к лицу, --x и --y говорят, куда смотреть в начале, середине и конце раздачи карт. mate — какая карта из четырёх отражается в зрачке */
const EYES = [
  [12.7,13.2,16.2,-35,0.26], [82.4,16.1,20.9,14,0.26], [24.7,20,19,-29,0.26], [22,49.2,19.8,-32,0.29], [74.4,37.8,12.4,36,0.31],
  [89.1,40.1,14.2,45,0.3], [79.4,57.7,13.2,3,0.24], [6.8,51.1,11.3,-39,0.31], [13.4,63,10.2,-20,0.21], [39.2,15.1,9.9,-17,0.32],
  [12.2,33.6,10,5,0.24], [70.2,5.8,7.3,18,0.25], [56,8.1,7.3,5,0.25], [49.3,25.7,8.3,-4,0.26], [33.9,5.7,6.4,-27,0.26],
  [47.5,7.8,8,-22,0.25], [64.1,12.3,6.8,17,0.29], [49,15.3,5.4,-40,0.23], [56.9,19.2,8.3,-17,0.23], [68.9,19.8,4.7,-18,0.3],
  [42,23.5,7.4,2,0.25], [33.3,28.7,7.6,-40,0.3], [59.6,27,6.1,38,0.27], [65.9,30.2,6.4,11,0.26], [38,33.3,6.4,-42,0.29],
  [55.9,34.1,8.4,22,0.25], [43.5,36.5,6.1,-52,0.25], [31.7,39,5.4,-37,0.35], [47.3,41.7,7.5,-35,0.25], [44.7,48.4,5.7,-28,0.22],
  [60.4,40.3,4.9,48,0.3], [66,40.7,8.2,38,0.23], [38.8,41.1,4.7,-42,0.27], [54.7,43.5,8.6,28,0.24], [33.3,47,7.4,-40,0.26],
  [60,48.4,7.4,55,0.25], [38.9,48.5,6.9,-35,0.23], [72,50.7,5.2,51,0.36], [67.6,54.4,7.1,41,0.21], [61.9,56.5,4.8,54,0.31],
  [35.9,59.5,8,-35,0.26], [27.2,59,4.5,-40,0.32], [65.8,61.9,6.5,42,0.29], [29.6,67.5,6.4,-41,0.33], [72.6,64,6.7,50,0.3],
].map(([x, y, w, tilt, mark], i, all) => {
  const away = (eye: number[]) => Math.hypot((eye[0] - 50) * 1.78, eye[1] - 46), far = away([x, y]);
  const look = ([tx, ty]: number[], n: number) => { const a = Math.atan2(ty - y, (tx - x) * 1.78) - (tilt * Math.PI) / 180; return [[`--x${n}`, `${(Math.cos(a) * 58).toFixed()}%`], [`--y${n}`, `${(Math.sin(a) * 34).toFixed()}%`]]; };
  const left = (eye: number[]) => eye[0] < 50, side = all.filter((eye) => left(eye) === left([x]));
  return { mate: (left([x]) ? 0 : 2) + (side.findIndex((eye) => eye[0] === x && eye[1] === y) % 2), style: css({
    left: `${x}%`, top: `${y}%`, width: `${w}%`, '--kx': i % 8, '--ky': i >> 3, '--tilt': `${tilt}deg`, '--mark': `${mark * 100}%`,
    '--late': `${Math.floor(all.filter((eye) => away(eye) > far).length / 9) * 0.14 + (i % 5) * 0.02}s`, '--near': `${(far * 0.0028).toFixed(3)}s`, '--idle': `${(0.5 + ((i * 7) % 11) * 0.12).toFixed(2)}s`,
    ...Object.fromEntries([[2, 96], [50, 120], [98, 96]].flatMap(look)),
  }) };
});

/** Нимб: тонкие круги и лучи вокруг головы */
const NIMBUS = Array.from({ length: 72 }, (_, i) => { const a = (i * Math.PI) / 36, at = (r: number) => `${(Math.cos(a) * r).toFixed()} ${(Math.sin(a) * r).toFixed()}`; return `M${at(560)}L${at(i % 6 ? (i % 2 ? 590 : 620) : 980)}`; }).join('') + [330, 548, 560, 800].map((r) => `M-${r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 -${r} 0`).join('');

/** Перья. Последние семь срываются раньше, на третьем, четвёртом и пятом ударе */
const PLUMES = many(22, 1066, (r, i) => ({ left: `${((i + r()) / 15) * 104 - 4 - (i > 14 ? 96 : 0)}%`, top: `${r() * 62 - 8}%`, '--s': 0.45 + r() ** 2 * 1.1, '--kind': i % 4, '--turn': `${r() * 300 - 150}deg`, '--sway': `${(i % 2 ? 1 : -1) * (3 + r() * 4)}vw`, '--late': `${i > 14 ? [-2.5, -1.7, -1.65, -0.92, -0.9, -0.85, -0.8][i - 15] : r() * 0.8}s` }));

/** suit — масть первой карты, suits — масти всех карт комбинации по порядку */
/** Врата, из которых бьют цепи: [центр на картинке в %, радиус в % её ширины, какой из двух рисунков, номер удара]. Кольцо за головой стоит отдельно */
const GATES = [[20.68, 61.9, 12.5, 0, 0], [79.17, 56.08, 7.3, 1, 1], [37.5, 91.27, 9.4, 1, 2], [99.55, 67.06, 12.5, 0, 3], [2.23, 81.75, 9.5, 1, 4], [23.88, 29.63, 7.2, 0, 2.5]].map(([x, y, r, kind, i]) => css({ left: `${x}%`, top: `${y}%`, width: `${r * 2}%`, '--kind': kind, '--i': i }));
/** Цепи: [откуда на картинке в %, угол, сколько до края экрана и какой толщины у врат (в % ширины картинки), во сколько раз толще у зрителя, номер удара].
    Плоскость цепи повёрнута к зрителю, поэтому звенья растут сами. Полоса свёрстана в --k раз крупнее, чем видна у врат: так ближний конец остаётся чётким */
const shots = (list: number[][]) => list.map(([x, y, turn, reach, thick, grow, i]) => { const k = grow / 1.6, lean = Math.acos(1.2 / grow), u = (n: number) => `calc(var(--u) * ${(n * k).toFixed(2)})`; return css({ left: `${x}%`, top: `${y}%`, '--turn': `${turn}deg`, '--lean': `${((-lean * 180) / Math.PI).toFixed(1)}deg`, '--k': (1 / k).toFixed(4), '--far': u((Math.tan(lean) * reach) / (grow - 1)), '--long': u(reach * 0.94), '--thick': u(thick), '--i': i }); });
const CHAIN_LINES = [[20.68, 61.9, -128.6, 36, 1.6, 3.6, 0], [79.17, 56.08, -52.4, 36, 1.5, 3.4, 1], [37.5, 91.27, -42.8, 80, 1.7, 2.3, 2], [99.55, 67.06, -153.3, 88, 1.7, 2.3, 3], [2.23, 81.75, -66, 54, 2, 2.9, 4]];
const CHAINS_BACK = shots(CHAIN_LINES.slice(2, 4)), CHAINS = shots([...CHAIN_LINES.slice(0, 2), CHAIN_LINES[4]]);
const Chains = ({ of }: { of: CSSProperties[] }) => of.map((style, i) => <div key={i} className="c-chain" style={style}><i /></div>);
/** Блики на звеньях: [на какой цепи, как далеко от врат в % ширины картинки, размер, когда после удара] */
const SPANGLES = [[4, 37, 1, 0.34], [1, 24, 0.8, 0.52], [3, 70, 0.9, 0.74], [0, 20, 0.7, 0.96], [2, 66, 1, 1.12], [4, 21, 0.8, 1.3]].map(([line, far, s, late]) => { const [x, y, turn] = CHAIN_LINES[line], a = (turn * Math.PI) / 180; return css({ left: `${(x + Math.cos(a) * far).toFixed(1)}%`, top: `${(y + (Math.sin(a) * far) / 0.5625).toFixed(1)}%`, '--s': s, '--late': `${late}s` }); });
/** Золотая пыль: медленно поднимается с самого начала */
const DUST = many(26, 3131, (r) => ({ left: `${r() * 100}%`, top: `${30 + r() * 75}%`, '--s': 0.45 + r() ** 2 * 1.4, '--late': `${-r() * 5}s`, '--drop': `${3.4 + r() * 2.6}s` }));

/** Осколки: [место и размер на исходной картинке 1344 × 756; где он на листе set-glass.webp; где там же он с отражением, −1 — отражения нет; во сколько раз мельче].
    Ось вращения поперёк пути от удара, поэтому осколок кувыркается наружу. Отражения проступают по кругу, по часовой стрелке */
const PANES = [
  [324, -3, 171, 167, 0, 1380, -1, -1], [423, -3, 282, 227, 197, 922, 481, 922], [409, 127, 147, 175, 921, 1163, -1, -1], [783, -3, 65, 58, 815, 1380, -1, -1],
  [880, -3, 229, 215, 765, 922, 0, 1163], [719, 213, 391, 267, 0, 653, 393, 653], [853, 384, 195, 239, 786, 653, 0, 922], [704, 581, 343, 178, 231, 1163, 576, 1163],
  [381, 285, 438, 331, 0, 0, 440, 0, 0.5], [288, 441, 388, 318, 0, 333, 390, 333], [150, -62, 199, 161, 173, 1380, -1, -1, 0.8], [1039, 356, 211, 86, 374, 1380, -1, -1],
  [1091, 172, 102, 64, 711, 1380, -1, -1], [280, 86, 51, 65, 658, 1380, -1, -1], [845, 57, 40, 35, 960, 1380, -1, -1], [1054, 133, 27, 37, 931, 1380, -1, -1],
  [1075, 586, 69, 66, 587, 1380, -1, -1], [262, 692, 47, 43, 882, 1380, -1, -1, 1], [64, 58, 47, 32, 1002, 1380, -1, -1, 1],
].map(([x, y, w, h, ax, ay, rx, ry, k = 1], i) => {
  const dx = x + (w * k) / 2 - 690, dy = y + (h * k) / 2 - 330, far = Math.hypot(dx, dy), small = w * h < 20000, turn = (Math.atan2(dx, -dy) / Math.PI + 2) % 2;
  return { seen: rx >= 0, style: css({
    '--x': x, '--y': y, '--w': w, '--h': h, '--k': k, '--ax': ax, '--ay': ay, '--rx': rx, '--ry': ry, '--nx': (-dy / far).toFixed(2), '--ny': (dx / far).toFixed(2), '--nz': i % 2 ? 0.6 : -0.6,
    '--spin': `${(small ? 220 : 74) + ((i * 37) % 7) * 11}deg`, '--tilt': `${small ? 46 : 9 + ((i * 5) % 4) * 2}deg`, '--dx': ((dx / far) * (small ? 5 : 2.6)).toFixed(1), '--dy': ((dy / far) * (small ? 5 : 2.6)).toFixed(1), '--ox': ((dx / far) * 74).toFixed(), '--oy': ((dy / far) * 62).toFixed(),
    '--see': `${(1.4 + turn * 0.24).toFixed(2)}s`, '--gleam': `${(2.7 + turn * 0.42).toFixed(2)}s`,
  }) };
});
/** Паутины трещин: у первой карты маленькая, у второй больше, у третьей на весь экран. Места те же, что у карт в combo.css (--px, --py) */
const CRACKS = [[-27, -20, 0], [-25, 21, 74], [3, -1, 201]].flatMap(([x, y, turn], i) => [setCrackA, setCrackB, setCrackC].slice(0, i + 1).map((src, k) => ({ src, style: css({ '--px': x, '--py': y, '--turn': `${turn}deg`, '--span': [22, 77, 250][k], '--at': `calc(var(--t0) + var(--step) * ${i})` }) })));
/** Размытые осколки у самых глаз: [куда улетает, в vw и vh; какой из трёх; на сколько повернётся; задержка] */
const NEAR = [[-62, -38, 1, 120, 0], [58, 46, 0, -150, 0.03], [-50, 58, 2, 90, 0.07], [66, -30, 2, -110, 0.1]].map(([x, y, kind, spin, late]) => css({ '--tx': `${x}vw`, '--ty': `${y}vh`, '--kind': kind, '--spin': `${spin}deg`, '--late': `${late}s` }));

const SCENES: Record<SceneId, (suit: string, suits: string) => ReactNode> = {
  'high-saber': () => (
    <>
      <i className="c-dawn" />
      <Box id="high-saber">
        <i className="c-ray" />
        <img className="c-art is-smear" src={saberDash} alt="" draggable={false} />
        <Art id="high-saber" className="is-full" />
        <img className="c-art is-dust" src={saberFx} alt="" draggable={false} />
        <img className="c-art is-blood" src={saberFx} alt="" draggable={false} />
        <i className="c-wink" />
      </Box>
      <Bits of={GOLD} className="c-gold" />
      <div className="c-thrust"><div><Box id="high-saber" className="is-over"><img className="c-art" src={saberBlade} alt="" draggable={false} /></Box></div></div>
    </>
  ),
  'pair-makima': () => (
    <Box id="pair-makima">
      {[makimaRingA, makimaRingB, makimaRingC].map((src, i) => <img key={src} className="c-nimb" style={css({ '--i': i })} src={src} alt="" draggable={false} />)}
      <Art id="pair-makima" />
    </Box>
  ),
  'two-eyes': (_, suits) => (
    <>
      <i className="c-aura" />
      <svg className="c-nimbus" viewBox="-1000 -1000 2000 2000"><path d={NIMBUS} /></svg>
      <Bits of={GLITTER} className="c-glitter" />
      <Box id="two-eyes">
        <Art id="two-eyes" className="is-figure" />
        <div className="c-eyes is-watching">{EYES.map(({ style }, i) => <i key={i} style={style}><b /></i>)}</div>
        <div className="c-eyes">{EYES.map(({ style, mate }, i) => <i key={i} className={'hd'.includes(suits[mate]) ? 'is-red' : undefined} style={style}><Suit suit={suits[mate]} /></i>)}</div>
        <Art id="tears" className="is-tears" />
      </Box>
    </>
  ),
  'set-glass': () => (
    <>
      <i className="c-lume" />
      <div className="c-girl"><Art id="set-glass" /><img className="c-iris" src={setIris} alt="" draggable={false} /></div>
      <div className="c-panes">{PANES.map(({ seen, style }, i) => <div key={i} className={`c-pane ${seen ? 'is-seen' : ''}`} style={style}><i />{seen && <i className="is-seen" />}</div>)}</div>
      <Bits of={NEAR} className="c-near" />
      {CRACKS.map(({ src, style }, i) => <img key={i} className="c-crack" style={style} src={src} alt="" draggable={false} />)}
    </>
  ),
  straight: () => (
    <>
      <Box id="straight">
        <img className="c-plate" src={gate} alt="" decoding="sync" draggable={false} />
        <img className="c-portal" src={gateRing} alt="" decoding="sync" draggable={false} />
        {GATES.map((style, i) => <i key={i} className="c-ghost" style={style} />)}
        {GATES.map((style, i) => <div key={i} className="c-gate" style={style}><i /><img className="c-kiln" src={goldGlow} alt="" draggable={false} /><img className="c-hoop" src={goldHoop} alt="" draggable={false} /></div>)}
        <Chains of={CHAINS_BACK} />
        <img className="c-boon" src={goldGlow} alt="" draggable={false} />
        {[[gilDark, 'is-dark'], [gil, 'is-full']].map(([src, name]) => <img key={name} className={`c-art ${name}`} src={src} alt="" decoding="sync" draggable={false} />)}
        <img className="c-sigil" src={gilGlow} alt="" draggable={false} />
        <img className="c-sigil is-gaze" src={gilGlow} alt="" draggable={false} />
        <Chains of={CHAINS} />
        <div className="c-chain is-tether"><i /></div>
        <div className="c-grip"><i /><i /></div>
        <Bits of={SPANGLES} className="c-spangles" />
      </Box>
      <i className="c-sill" />
      <Bits of={DUST} className="c-dust" />
      <Bits of={GLITTER} className="c-glitter" />
      <div className="c-leash"><i /></div>
      <div className="c-lustre"><i /></div>
    </>
  ),
  'flush-slash': () => ( // decoding="sync": иначе на экранах 4K фигура посреди сцены на миг пропадает
    <>
      <div className="c-split"><i className="c-wound" /></div>
      <div className="c-split is-doors"><Door up /><Door up={false} /></div>
      <i className="c-ember" />
      <Bits of={GLITTER} className="c-glitter" />
      <div className="c-split is-behind"><Cuts of={CUTS_BACK} /></div>
      <i className="c-negative" />
      <Box id="flush-slash">
        <i className="c-hem" style={{ clipPath: HEM }} />
        {[[sukunaPaint, 'c-art is-paint'], [sukunaBlades, 'c-art is-blades'], [sukuna, 'c-art is-body'], [sukunaMarks, 'c-marks']].map(([src, name]) => <img key={name} className={name} src={src} alt="" decoding="sync" draggable={false} />)}
      </Box>
      <Bits of={SPRAY} className="c-spray" />
      <div className="c-split is-front">
        <Cuts of={CUTS} />
        {CARD_CUTS.map((of, i) => <div key={i} className="c-struck" style={css({ '--i': i, '--mid': i - 2 })}><Cuts of={of} /><b /></div>)}
        <b className="c-hairline" />
      </div>
      <div className="c-split is-over">{SLICES.map(([i, late, a, b, , , size], k) => <div key={k} className="c-struck" style={css({ '--mid': i - 2 })}><Cuts of={[css({ '--late': `${late}s`, '--x': `calc(var(--card) * ${((a[0] + b[0]) / 2 - 0.35).toFixed(3)})`, '--y': `calc(var(--card) * ${((a[1] + b[1]) / 2 - 0.5).toFixed(3)})`, '--turn': `${((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + (k % 2) * 180).toFixed(1)}deg`, '--long': `${size}vmin`, '--row': 0, '--flip': 1 })]} /></div>)}</div>
      <i className="c-huge" />
      <i className="c-huge is-second" />
      <i className="c-slit" />
    </>
  ),
  full: () => (
    <>
      <Box id="full"><i className="c-moonlight" /><img className="c-moon" src={moon} alt="" draggable={false} /><i className="c-veil" /><Art id="full" className="is-shade" /><Art id="full" className="is-core" /><Art id="full" className="is-full" /></Box>
      <i className="c-dusk" />
      <Bits of={BED_FAR} className="c-bed" />
      <i className="c-mist" />
      <Bits of={BED_NEAR} className="c-bed is-near" />
      <div className="c-whirl">{[petalsFar, petalsMid, petalsNear].map((src) => <img key={src} src={src} alt="" draggable={false} />)}</div>
      <Bits of={WAFT} className="c-waft" />
    </>
  ),
  'two-esper': () => (
    <>
      <div className="c-blaze"><div><i /><i /><i /></div></div>
      <i className="c-rift" />
      <Bits of={RUBBLE_FAR} className="c-rubble" />
      <i className="c-surge" />
      <Box id="two-esper">
        <i className="c-halo" /><Art id="esper-dark" /><Art id="two-esper" className="is-full" />
        <div className="c-gale"><i /><i /><i /><i /></div>
        <Bits of={TWIST_STONES} className="c-twist" />
      </Box>
      <i className="c-surge is-front" />
      <Bits of={MOTES} className="c-motes" />
    </>
  ),
  'quads-lounge': () => (
    <>
      <i className="c-gilt" />
      <svg className="c-fan" viewBox="-1000 -1000 2000 1000"><path d={FAN} /></svg>
      <div className="c-lamps"><i /><i /><i /><i /></div>
      <Box id="quads-lounge">{[0, 1, 2, 3].map((i) => <Art key={i} id="quads-lounge" className="is-spot" />)}<Art id="quads-lounge" className="is-full" /><i className="c-glint" /><i className="c-glint is-b" /></Box>
      <div className="c-haze"><i /><i /></div>
      <Bits of={GLITTER} className="c-glitter" />
    </>
  ),
  'straight-flush': (suit) => (
    <>
      <svg className="c-focus" viewBox="-1000 -1000 2000 2000"><path d={FOCUS_FAR} /><path d={FOCUS_NEAR} /></svg>
      <i className="c-slash" /><i className="c-slash is-b" />
      <i className="c-shock" /><i className="c-shock is-b" />
      <Bits of={SPARKS} className="c-gather"><Suit suit={suit} /></Bits>
      <Bits of={SPARKS} className="c-sparks"><Suit suit={suit} /></Bits>
      <i className="c-star" />
      <Box id="straight-flush"><Art id="straight-flush" /><Art id="straight-flush" className="is-lit" /></Box>
    </>
  ),
  royal: () => (
    <>
      <i className="c-corona" />
      <i className="c-beams" />
      <img className="c-dial is-trail" src={wheel} alt="" draggable={false} />
      <img className="c-dial" src={wheel} alt="" draggable={false} />
      <img className="c-dial is-hot" src={wheel} alt="" draggable={false} />
      {[0, 1, 2, 3, 4.1875].map((i) => <img key={i} className="c-toll" style={css({ '--i': i })} src={goldHoop} alt="" draggable={false} />)}
      <Bits of={PLUMES} className="c-plumes" />
      <Bits of={GLITTER} className="c-glitter" />
      <Box id="royal"><Art id="royal" /><img className="c-crown" src={crown} alt="" draggable={false} /></Box>
      <i className="c-shade" />
    </>
  ),
};

/** Надпись по частям: между ними стоит фигура */
const SPLIT: Partial<Record<SceneId, string[]>> = { 'pair-makima': ['ПА', 'РА'], straight: ['С', 'Т', 'Р', 'И', 'Т'], 'flush-slash': ['ФЛ', 'ЕШ'], royal: ['РОЯЛ', '-', 'ФЛЕШ'] };

/** Какая сцена будет в этой раздаче */
export const sceneOf = (rank: number, handNo: number): SceneId => COMBOS[rank][1][comboIndex(rank, handNo)];

/** kicker — комбинация лежала на столе, решил кикер: сцена та же, что у старшей карты, но с другим словом */
export function Combo({ rank, scene, kicker, cards, names, face, waiting = false, leaving }: { rank: number; scene: SceneId; kicker?: boolean; cards: Card[]; names: string; face: ReactNode; waiting?: boolean; leaving: boolean }) {
  const lines = kicker ? ['КИКЕР'] : SPLIT[scene] ?? COMBOS[rank][0], suits = cards.map((c) => c[1]).join(''), suit = suits[0] ?? 's';
  const art = useMemo(() => SCENES[scene](suit, suits), [scene, suit, suits]);
  const vars = css({ '--ms': `${COMBO_MS[rank][COMBOS[rank][1].indexOf(scene)]}ms`, '--letters': Math.max(...lines.map((l) => l.length)), '--count': Math.max(cards.length, 1), '--suit': suit === 'h' || suit === 'd' ? 'var(--red-ink)' : 'var(--black)' });
  const root = useRef<HTMLDivElement>(null), held = useRef<Animation[]>([]);
  // пока идёт пауза перед показом, сцена уже собрана, но не видна и стоит на месте: браузер успевает подготовить картинки и не замирает посреди движения
  useLayoutEffect(() => {
    // список берём один раз: те, что к WARM_MS уже закончились, браузер потом не отдаёт
    if (waiting) held.current = root.current!.getAnimations({ subtree: true });
    for (const a of held.current) { a.currentTime = waiting ? WARM_MS : 0; if (waiting) a.pause(); else a.play(); }
  }, [waiting]);
  const stage = (
    <>
      <div className="c-back" />
      {art}
      <div className="c-text">
        <strong>{lines.map((l, i) => <b key={i}>{scene === 'high-saber' || scene === 'two-esper' ? [...l].map((ch, j) => <i key={j} style={css({ '--j': j + i * 2 })}>{scene === 'two-esper' ? <span>{ch}</span> : ch}</i>) : l}{scene === 'full' && <Bits of={DRIPS[i]} className="c-drips" />}</b>)}</strong>
        <div className="c-cards">{cards.map((c, i) => <div key={c} className={rank === 6 && i > 2 ? 'is-pair' : undefined} style={css({ '--i': i, '--mid': i - (cards.length - 1) / 2 })}>{scene === 'flush-slash' ? <Sliced card={c} i={i} /> : <CardView card={c} />}</div>)}</div>
        <div className="c-who"><div>{face}</div><span>{names}</span></div>
      </div>
    </>
  );
  return (
    <div ref={root} className={`cutin combo c-${scene} ${waiting ? 'is-waiting' : ''} ${leaving ? 'is-leaving' : ''}`} style={vars} aria-hidden="true">
      <div className="c-shake">{stage}</div>
      {scene === 'flush-slash' && <><div className="c-shake is-twin is-high">{stage}</div><div className="c-shake is-twin">{stage}</div><i className="c-huge is-exit" /></>}
    </div>
  );
}
