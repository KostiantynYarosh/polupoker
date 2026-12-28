import { randomInt } from 'node:crypto';
import type { Card } from '../shared/types';

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';

export const rankOf = (c: Card) => RANKS.indexOf(c[0]) + 2;
export const suitOf = (c: Card) => c[1];

export function newDeck(): Card[] {
  const deck: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(r + s);
  // Фишер–Йетс на криптографическом рандоме — чтобы никто не жаловался на «подкрученный» рандом
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
