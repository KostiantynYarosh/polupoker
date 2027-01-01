import type { Card, SeatView } from '../shared/types';

// Чем на самом деле выиграна раздача: комбинацией со своей картой, кикером или тем, что лежит на столе у всех.

const RANKS = '23456789TJQKA';
const byRank = (a: Card, b: Card) => RANKS.indexOf(b[0]) - RANKS.indexOf(a[0]);
/** Сколько кикеров добирают до пяти карт. Ключ — handRank; у остальных комбинаций кикеров нет */
const KICKERS: Record<number, number> = { 0: 4, 1: 3, 2: 1, 3: 2, 7: 1 };

/** Карты комбинации без кикеров. Для слабых рук считаем сами: сервер присылает их только начиная с сета */
export function comboCards(seat: SeatView, board: Card[]): Card[] {
  const rank = seat.handRank!;
  if (rank > 2) return seat.comboCards;
  const cards = [...board, ...seat.cards].filter((c): c is Card => !!c).sort(byRank);
  return rank === 0 ? cards.slice(0, 1) : cards.filter((c) => cards.filter((x) => x[0] === c[0]).length === 2).slice(0, rank * 2);
}

/** Кикеры по старшинству. При равных картах берём ту, что на столе: своя тогда ничего не добавила */
export function kickers(seat: SeatView, board: Card[]): Card[] {
  const combo = comboCards(seat, board);
  return [...board, ...seat.cards].filter((c): c is Card => !!c && !combo.includes(c)).sort(byRank).slice(0, KICKERS[seat.handRank!] ?? 0);
}

/** 'hand' — в комбинации есть своя карта, 'board' — всё лежит на столе, иначе кикер, который решил раздачу */
export function wonBy(seat: SeatView, seats: (SeatView | null)[], board: Card[]): 'hand' | 'board' | Card {
  if (!(seat.handRank! in KICKERS) || comboCards(seat, board).some((c) => seat.cards.includes(c))) return 'hand';
  const mine = kickers(seat, board), own = mine.filter((c) => seat.cards.includes(c));
  if (!own.length) return 'board';
  // комбинация со стола есть у всех, так что с проигравшими сравниваем кикеры по порядку: решил тот, где отстал последний из них
  const losers = seats.filter((s): s is SeatView => !!s && s.handRank !== null && s.won === 0);
  const at = Math.max(-1, ...losers.map((s) => kickers(s, board).findIndex((c, i) => c[0] !== mine[i][0])));
  return own.includes(mine[at]) ? mine[at] : own[0];
}
