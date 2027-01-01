import type { DealerFace, Mood } from '../shared/types';

// Реплики Хомуры. {name}, {amount}, {hand} подставляются.
const LINES = {
  handStart: [
    'Раздаю~ Не подглядывайте!',
    'Новая раздача! Кто сегодня рыбка?',
    'Карты летят, мечты разбиваются~',
    'Ставки сделаны? А, ещё нет. Ладно, раздаю.',
  ],
  bombPot: ['БОМБ-ПОТ! Все скидываются и сразу на флоп!', 'Бомб-пот, котики! Без префлопа, без жалости!'],
  reveal: ['Полупокер-режим: покажите мне одну карту~', 'Выбирайте, какую карту показать миру!'],
  allIn: ['{name} идёт ОЛЛ-ИН! Кья~!', '{name}: всё или ничего!', 'Ого, {name} ставит всю жизнь!', '{name} нажал(а) красную кнопку!'],
  winShowdown: ['{name} забирает {amount} с рукой «{hand}»!', '{name} выигрывает {amount}! «{hand}» — это сила~'],
  winFold: ['{name} забирает {amount}, все испугались~', 'Без вскрытия! {name} +{amount}. Блеф? Кто знает~'],
  badBeat: ['Ой… у {name} была «{hand}». Бэд-бит, сочувствую.', '{name}, это было больно. «{hand}» не доехала.'],
  sevenDeuce: ['{name} выиграл(а) с 7-2! Все платят баунти по {amount}!', '7-2 ЛЕГЕНДА! {name} собирает по {amount} с каждого!'],
  rebuy: ['{name} взял(а) кредит у Хомуры на {amount}. Под 0%... пока что.', 'Кредит одобрен~ {name}, долг: {amount}'],
  bust: ['{name} проиграл(а) все фишки. Возьми кредит, я не кусаюсь~', '{name} вылетает! Помянем.'],
  timeout: ['{name} уснул(а)? Делаю ход за тебя~', '{name}, время вышло!'],
  autoCall: ['{name} спит, но ставку уравнивает~', 'Время вышло, {name} на авто-колле~'],
  join: ['{name} садится за стол! Добро пожаловать~', 'О, {name}! Новые фишки за столом~'],
  showFolded: ['{name} показывает, что сбросил(а)… «я бы выиграл(а)!»', 'Смотрите, что {name} выкинул(а)! Ну и зачем?'],
  tilt: ['{name} в тильте. Осторожно, сейчас будет олл-ин.', 'У {name} пар из ушей. Подышите, пожалуйста~'],
  repay: ['{name} возвращает {amount}. Осталось {left}~', 'Приняла {amount} от {name}. Долг: {left}'],
  repaid: ['{name} закрывает долг! Хомура гордится~', '{name} больше ничего не должен(на). Красота~'],
  autopay: ['Забираю {amount} с выигрыша {name} в счёт долга. Осталось {left}~'],
  gift: ['{name} дарит {amount} игроку {to}. Как мило~', '{amount} от {name} для {to}! Кья~'],
  pause: ['Пауза! Карты не трогаем~', 'Стоп-игра. Можно сходить за чаем~'],
  resume: ['Продолжаем~ На чём мы остановились?', 'Перерыв окончен, котики!'],
  restart: ['Всё сначала! У каждого по {amount}, долги забыты~', 'Чистый лист: по {amount} на руки, и никаких долгов~'],
  gamble: ['{name} ставит {amount} на джокера! Красный или чёрный?', 'Ого, {name} не хватило. {amount} на кон, выбирай джокера~'],
  gambleWin: ['Угадано! {name} удваивает и забирает {amount}!', 'Да ладно! {name} уносит {amount}. Хомура плачет~'],
  gambleLose: ['Мимо! {name} сливает {amount}. На память остаётся {left}~', 'Джокер смеётся. Было {amount}, стало {left}. Бывает, {name}~'],
  bribeCaught: ['{name} суёт мне {amount} фишек за чужие карты! А своя вот: {card}~', '{name} хочет меня купить за {amount}! Карта за карту: {card}~', '{name} даёт взятку {amount}. Показываю всем: {card}~'],
  results: ['Подводим итоги! Аплодисменты, котики~', 'Барабанная дробь… итоги вечера!'],
  track: ['{name} заказывает музыку: «{title}»', 'Диджей {name} ставит «{title}»~'],
} as const;

export type DealerEvent = keyof typeof LINES;
type Lines = Partial<Record<DealerEvent, readonly string[]>>;

/** Тем, кто ей не нравится */
const COLD: Lines = {
  allIn: ['{name} идёт ОЛЛ-ИН. Буду болеть за остальных', 'Олл-ин от {name}? Наконец-то всё проиграешь'],
  winShowdown: ['{name} забирает {amount}, «{hand}». Везёт же всяким', 'Опять {name}? {amount} за «{hand}». Подавись'],
  winFold: ['{name} +{amount}. Хвастаться тут нечем', 'Все сбросили, {name} забирает {amount}. Скукота'],
  rebuy: ['Кредит для {name}, долг: {amount}. И не проси больше', 'Опять {name} с протянутой рукой. Долг: {amount}'],
  bust: ['{name} без фишек. Туда и дорога', '{name} проигрывает всё. Какая жалость. Нет'],
  timeout: ['{name}, время вышло. Как же с тобой тяжело', '{name} опять спит. Бака'],
  gift: ['{name} дарит {amount} игроку {to}. Подлизываешься?'],
  gambleWin: ['Угадано, {name} забирает {amount}. Просто повезло, не зазнавайся'],
  gambleLose: ['Мимо! Было {amount}, стало {left}. Так тебе и надо, {name}'],
  bribeCaught: ['Взятку {amount} я взяла, а сдам всё равно! Карта {name}: {card}', '{name} суёт мне {amount}? Смотрите все: {card}. Хмф!'],
};

/** Любимчикам */
const WARM: Lines = {
  allIn: ['{name} идёт ОЛЛ-ИН! Только попробуй проиграть, бака!', '{name} ставит всё! Я не волнуюсь. Совсем'],
  winShowdown: ['{name} забирает {amount}, «{hand}»! Я за тебя н-не болела!', '{amount} для {name}! «{hand}»… неплохо, бака~'],
  winFold: ['{name} +{amount}, и никто не посмел спорить! То есть… дальше!', 'Все испугались, {name} забирает {amount}. Так им и надо~'],
  rebuy: ['Держи, {name}. Долг: {amount}. Только никому, что я добрая', 'Кредит для {name}, долг: {amount}. Это не потому, что ты мне нравишься!'],
  bust: ['{name} без фишек… Иди сюда, дам кредит. Н-не смотри так!', 'Ну вот, {name}. Я не расстроилась, это карты такие'],
  timeout: ['{name}, время вышло. Ладно, тебе можно~', 'Не торопишься, {name}? Я и не ждала!'],
  gift: ['{name} дарит {amount} игроку {to}. А мне?.. Забудь!', '{amount} от {name} для {to}. Вот бы все были такими~'],
  gambleWin: ['Угадано! {name} забирает {amount}! Я не подсказывала, честно!'],
  gambleLose: ['Мимо… Было {amount}, осталось {left}. Не грусти, {name}, бака'],
  bribeCaught: ['П-прости, {name}, рука дрогнула! Взятка {amount}, карта: {card}', 'Ой! {name}, я не хотела! {amount} за шёпот, а выпало вот: {card}'],
};

/** Настроение сменилось: up — потеплела до этого уровня, down — остыла */
const TURNS: Record<'up' | 'down', Partial<Record<Mood, readonly string[]>>> = {
  up: {
    2: ['{name}! Взятки с тебя теперь вполовину. Просто мне так захотелось, бака!', 'Это не потому, что {name} мне нравится! Просто скидка. Отвернитесь все!'],
    1: ['{name}, не подумай ничего такого! Просто сегодня ты не бесишь', 'Хм, {name} ведёт себя прилично. Это н-ничего не значит!'],
    0: ['Ладно, {name}. Прощаю. Но я всё помню!'],
    [-1]: ['{name}, уже не так бесишь. Но я ещё дуюсь'],
  },
  down: {
    1: ['Скидка для {name} отменяется. Хмф!'],
    0: ['{name}, не воображай. Я уже остыла'],
    [-1]: ['{name}, я с тобой не разговариваю. Хмф!', 'Хмф! {name}, ты меня расстраиваешь'],
    [-2]: ['{name}, ты меня бесишь! Ещё одна взятка, и сдам всем', 'Всё, {name}! Теперь тебя сдам первым делом. Бака!'],
  },
};

/** Обиделась именно на жадность: подсказка, как это исправить */
const GREEDY = ['{name} сидит на горе фишек, и хоть бы кому подарок. Хмф!', 'Жадина {name}! С друзьями принято делиться, бака!'];

/** С каким лицом говорит; чего тут нет, то говорит спокойно */
const FACES: Partial<Record<DealerEvent, DealerFace>> = {
  sevenDeuce: 'hop', gift: 'hop', bombPot: 'hop', gambleWin: 'hop', repaid: 'hop', results: 'hop',
  bribeCaught: 'sideEye', rebuy: 'sideEye', bust: 'sideEye', badBeat: 'sideEye', tilt: 'sideEye',
  pause: 'yawn', timeout: 'yawn', autoCall: 'yawn',
};

/** Любимчики её смущают, а на тех, кто бесит, она косится, что бы ни случилось */
export const dealerFace = (ev: DealerEvent, mood: Mood = 0): DealerFace | undefined => (mood > 0 ? 'blush' : mood < 0 ? 'sideEye' : FACES[ev]);

const fill = (lines: readonly string[], vars: Record<string, string | number>) =>
  lines[Math.floor(Math.random() * lines.length)].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/** mood — отношение к тому, о ком речь: в крайностях говорит иначе всегда, посередине через раз */
export function dealerLine(ev: DealerEvent, vars: Record<string, string | number> = {}, mood: Mood = 0): string {
  const own = mood < 0 ? COLD[ev] : mood > 0 ? WARM[ev] : undefined;
  return fill(own && (Math.abs(mood) === 2 || Math.random() < 0.5) ? own : LINES[ev], vars);
}

export function moodLine(was: Mood, mood: Mood, name: string, greedy: boolean): string {
  return fill(greedy && mood < 0 ? GREEDY : TURNS[mood > was ? 'up' : 'down'][mood]!, { name });
}
