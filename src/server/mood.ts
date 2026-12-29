import type { Mood } from '../shared/types';

// Симпатия Поли-тян: у каждого человека счёт от -60 до 60, из него пять настроений.

/** За что меняется отношение и сколько очков самое большее за одну раздачу */
export const FEELINGS = {
  gift: 12, // подарил фишки другому
  repay: 10, // вернул долг сам, не дожидаясь списания
  track: 5, // заказал музыку
  bribe: 3, // деньги она любит
  show: 1, // показал сброшенные карты
  credit: -6, // взял кредит
  greed: -2, // сидит на горе фишек и ни с кем не делится
} as const;
export type Feeling = keyof typeof FEELINGS;

export const MOOD_LIMIT = 60;
/** Жадина: фишек вдвое больше начальных, а щедрости нет столько раздач подряд */
export const GREED = { stacks: 2, hands: 10 };

/** Как отношение меняет взятку: врёт, сдаёт всему столу, доля цены */
export const DEALS: Record<Mood, { lie: number; caught: number; price: number }> = {
  [-2]: { lie: 0.3, caught: 0.3, price: 1 },
  [-1]: { lie: 0.3, caught: 0.2, price: 1 },
  0: { lie: 0.3, caught: 0.1, price: 1 },
  1: { lie: 0.2, caught: 0.1, price: 1 },
  2: { lie: 0.1, caught: 0.05, price: 0.5 },
};
/** Должникам врёт чаще при любом настроении */
export const DEBTOR_LIE = 0.2;

const at = (score: number): Mood => (score <= -40 ? -2 : score <= -15 ? -1 : score < 15 ? 0 : score < 40 ? 1 : 2);

/** Обратно к нейтральному отходит с запасом в 5 очков, чтобы на границе не менять мнение каждую раздачу */
export function moodOf(score: number, was: Mood): Mood {
  const next = at(score);
  return Math.abs(next) < Math.abs(was) && at(score + Math.sign(was) * 5) === was ? was : next;
}
