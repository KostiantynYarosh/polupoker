import type { Card } from '../shared/types';
import { rankOf, suitOf } from './cards';

export interface HandResult {
  score: number[]; // [категория, ...кикеры] — сравнивается лексикографически
  category: number;
  name: string;
  cards: Card[]; // пять карт, из которых она собрана
}

const CATEGORY = ['Старшая карта', 'Пара', 'Две пары', 'Сет', 'Стрит', 'Флеш', 'Фулл-хаус', 'Каре', 'Стрит-флеш'];
const R = (n: number) => ({ 14: 'A', 13: 'K', 12: 'Q', 11: 'J', 10: '10' } as Record<number, string>)[n] ?? String(n);

function eval5(cards: Card[]): number[] {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  const uniq = new Set(ranks).size === 5;
  let straightHigh = 0;
  if (uniq) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks[0] === 14 && ranks[1] === 5) straightHigh = 5; // колесо A-2-3-4-5
  }
  if (straightHigh && flush) return [8, straightHigh];

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const kick = (from: number) => groups.slice(from).map((g) => g[0]);

  if (groups[0][1] === 4) return [7, groups[0][0], groups[1][0]];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, groups[0][0], groups[1][0]];
  if (flush) return [5, ...ranks];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][1] === 3) return [3, groups[0][0], ...kick(1)];
  if (groups[0][1] === 2 && groups[1][1] === 2) return [2, groups[0][0], groups[1][0], groups[2][0]];
  if (groups[0][1] === 2) return [1, groups[0][0], ...kick(1)];
  return [0, ...ranks];
}

export function compareScores(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function describe(score: number[]): string {
  const [cat, a, b] = score;
  switch (cat) {
    case 0: return `${CATEGORY[0]} ${R(a)}`;
    case 1: return `Пара ${R(a)}`;
    case 2: return `Две пары ${R(a)} и ${R(b)}`;
    case 3: return `Сет ${R(a)}`;
    case 4: return `Стрит до ${R(a)}`;
    case 5: return `Флеш до ${R(a)}`;
    case 6: return `Фулл-хаус ${R(a)} на ${R(b)}`;
    case 7: return `Каре ${R(a)}`;
    case 8: return a === 14 ? 'РОЯЛ-ФЛЕШ' : `Стрит-флеш до ${R(a)}`;
  }
  return CATEGORY[cat];
}

export function bestHand(cards: Card[]): HandResult {
  let best: number[] | null = null;
  let five: Card[] = [];
  const n = cards.length;
  const pick: Card[] = [];
  const rec = (start: number) => {
    if (pick.length === 5) {
      const s = eval5(pick);
      if (!best || compareScores(s, best) > 0) { best = s; five = [...pick]; }
      return;
    }
    for (let i = start; i <= n - (5 - pick.length); i++) {
      pick.push(cards[i]);
      rec(i + 1);
      pick.pop();
    }
  };
  rec(0);
  const score = best!;
  return { score, category: score[0], name: describe(score), cards: five };
}

/** Карты для врезки на вскрытии, без кикеров: сет — три, каре — четыре, фулл-хаус — три и две, стрит — по порядку */
export function comboCards({ category, score, cards }: HandResult): Card[] {
  const same = (r: number) => cards.filter((c) => rankOf(c) === r);
  if (category === 3 || category === 7) return same(score[1]);
  if (category === 6) return [...same(score[1]), ...same(score[2])];
  if (category === 5) return [...cards].sort((a, b) => rankOf(b) - rankOf(a));
  // в стрите A-2-3-4-5 туз стоит первым
  const at = (c: Card) => (score[1] === 5 && rankOf(c) === 14 ? 1 : rankOf(c));
  if (category === 4 || category === 8) return [...cards].sort((a, b) => at(a) - at(b));
  return [];
}

/** Грубая сила руки 0..1 для ботов */
export function roughStrength(hole: Card[], board: Card[]): number {
  if (board.length === 0) {
    const [a, b] = hole.map(rankOf).sort((x, y) => y - x);
    let s = (a + b) / 30;
    if (a === b) s = 0.5 + a / 28;
    if (suitOf(hole[0]) === suitOf(hole[1])) s += 0.05;
    if (a - b === 1) s += 0.03;
    return Math.min(1, s);
  }
  const cat = bestHand([...hole, ...board]).category;
  return [0.2, 0.45, 0.65, 0.75, 0.85, 0.88, 0.93, 0.97, 1][cat];
}
