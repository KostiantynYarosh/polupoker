import { useEffect, useRef, useState, type ReactNode } from 'react';
import { COMBO_LEAD_MS, comboMs, CUTIN_MS, CUTIN_QUEUE, WIN_LEAD_MS, WIN_MS, WIN_QUICK_MS, type Card, type SeatView, type TableView } from '../shared/types';
import { comboCards, kickers, wonBy } from './hands';

// Очередь сцен поверх стола и врезка на олл-ин. Сцены комбинаций в combo.tsx, куш в kush.tsx. Кликам не мешают.

type Scene = { id: number; seat: SeatView } & ({ kind: 'allin' } | { kind: 'combo'; rank: number; kicker: boolean; cards: Card[]; names: string; handNo: number } | { kind: 'win'; quick: boolean });
const LEAVE_MS = 200;
const list = new Intl.ListFormat('ru');
let sceneId = 0;

/** Сравнивает два соседних состояния стола: кто пошёл олл-ин и чем выиграли на вскрытии */
function newScenes(was: TableView, view: TableView): Scene[] {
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
    const by = top && wonBy(top, view.seats, view.board);
    // комбинация целиком на столе: она есть у всех, поэтому вместо неё сцена про кикер. Если и кикеры со стола, показывать нечего
    if (top && by !== 'board') {
      const kicker = by !== 'hand', level = (s: SeatView) => s.handName + (kicker ? kickers(s, view.board).map((c) => c[0]).join('') : '');
      out.push({ id: ++sceneId, kind: 'combo', seat: top, rank: kicker ? 0 : top.handRank!, kicker, cards: kicker ? [by] : comboCards(top, view.board), handNo: view.handNo, names: list.format(winners.filter((s) => level(s) === level(top)).map((s) => s.name)) });
    }
    // куш всегда после комбинации
    const lucky = view.bigWin && view.seats.find((s) => s?.playerId === view.bigWin!.playerId);
    if (lucky) out.push({ id: ++sceneId, kind: 'win', seat: lucky, quick: view.bigWin!.quick });
  }
  return out;
}

/** scene: что сейчас на экране. next: та же сцена, но отдаётся раньше, уже на паузе перед показом */
export function useScene(view: TableView): { scene: Scene | null; next: Scene | null; leaving: boolean } {
  const prev = useRef<TableView | null>(null);
  const [queue, setQueue] = useState<Scene[]>([]);
  const [shown, setShown] = useState(0); // какая врезка уже выдержала паузу перед показом
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const was = prev.current;
    prev.current = view;
    const add = was && was !== view ? newScenes(was, view) : [];
    if (add.length) setQueue((q) => add.reduce((all, s) => (s.kind === 'allin' && all.length >= CUTIN_QUEUE ? all : [...all, s]), q));
  }, [view]);
  const next = queue[0] ?? null;
  useEffect(() => {
    if (!next) return;
    const [lead, ms] = next.kind === 'allin' ? [0, CUTIN_MS] : next.kind === 'win' ? [WIN_LEAD_MS, next.quick ? WIN_QUICK_MS : WIN_MS] : [COMBO_LEAD_MS, comboMs(next.rank, next.handNo)];
    const on = setTimeout(() => setShown(next.id), lead);
    const out = setTimeout(() => setLeaving(true), lead + ms - LEAVE_MS);
    const end = setTimeout(() => { setLeaving(false); setQueue((q) => q.slice(1)); }, lead + ms);
    return () => { clearTimeout(on); clearTimeout(out); clearTimeout(end); };
  }, [next?.id]);
  return { scene: next && (next.kind === 'allin' || shown === next.id) ? next : null, next, leaving };
}

export const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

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
export const FOCUS_FAR = needles(110, 77, 330), FOCUS_NEAR = needles(44, 991, 430);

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
