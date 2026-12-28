import type { Card } from './types';

const SUIT_NAME: Record<string, string> = { s: 'пик', h: 'червей', d: 'бубен', c: 'треф' };
const RANK_NAME: Record<string, string> = { T: '10', J: 'валет', Q: 'дама', K: 'король', A: 'туз' };

/** «дама червей», «10 пик» */
export const cardName = (card: Card) => `${RANK_NAME[card[0]] ?? card[0]} ${SUIT_NAME[card[1]]}`;
