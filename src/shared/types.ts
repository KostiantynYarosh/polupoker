// Общие типы между клиентом и сервером.

export type Card = string; // "As", "Td", "7h" — ранг + масть (s h d c)


export type Phase = 'waiting' | 'reveal' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export interface Settings {
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  turnTime: number; // сек на ход
  revealTime: number; // сек на выбор открытой карты
  gambleOffer: number; // сек на то, чтобы после победы решиться на «Красное-чёрное»
  gambleTime: number; // сек на выбор джокера и цвета
  halfMode: boolean; // режим «Полупокер»: одна карта каждого игрока видна всем
  sevenDeuceBounty: number; // в больших блайндах, 0 = выкл
  bombPotEvery: number; // каждая N-ая раздача — бомб-пот, 0 = выкл
}

export const DEFAULT_SETTINGS: Settings = {
  startingStack: 2000,
  smallBlind: 10,
  bigBlind: 20,
  turnTime: 15,
  revealTime: 12,
  gambleOffer: 6,
  gambleTime: 15,
  halfMode: false,
  sevenDeuceBounty: 0,
  bombPotEvery: 0,
};

export interface SeatView {
  idx: number;
  playerId: string;
  name: string;
  character: string;
  isBot: boolean;
  connected: boolean;
  stack: number;
  bet: number;
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  lastAction: string | null;
  /** null = рубашка; пустой массив = нет карт */
  cards: (Card | null)[];
  revealIdx: number | null;
  /** карта, которую Хомура открыла всем за взятку */
  leakIdx: number | null;
  /** комбинация на вскрытии: 0 — старшая карта … 8 — стрит-флеш, 9 — роял-флеш */
  handRank: number | null;
  /** карты этой комбинации для врезки; пусто, если рука слабее сета */
  comboCards: Card[];
  showCards: boolean;
  lossStreak: number;
  debt: number;
  won: number;
  handName: string | null;
  leaving: boolean;
  camOn: boolean;
}

export interface MyView {
  seatIdx: number;
  toCall: number;
  canCheck: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  canRaise: boolean;
  canRebuy: boolean;
  canShow: boolean;
  /** время вышло — уравнять, а не сбросить */
  autoCall: boolean;
  needReveal: boolean;
  hole: Card[];
  /** можно ли сейчас дать взятку дилеру (раз за раздачу) и почём */
  canBribe: boolean;
  bribeCost: number;
  /** как ко мне относится Хомура */
  mood: Mood;
  /** что Хомура нашептала в этой раздаче; правда ли это, клиент не знает */
  whisper: { playerId: string; card: Card } | null;
}

/** Сколько процентов каждого выигранного банка уходит в счёт долга */
export const DEBT_PERCENT = 20;

/** «Красное-чёрное»: единственный победитель ставит весь выигрыш на цвет одного из двух джокеров */
export const GAMBLE_BACK = 10; // сколько процентов ставки возвращается при промахе
export type JokerColor = 'red' | 'black';
export interface GambleView {
  playerId: string;
  /** offer — предложили, pick — выбирает карту и цвет, done — джокеры открыты */
  stage: 'offer' | 'pick' | 'done';
  stake: number;
  pick: number | null;
  color: JokerColor | null;
  /** под какой картой красный джокер; до конца известно только серверу */
  red: number | null;
  win: boolean;
  /** сколько в итоге досталось игроку: удвоенная ставка или остаток */
  paid: number;
}

/** Итоги вечера. fish: сколько проиграл и за сколько раздач; bluff: сколько блефов и самый большой банк; debt: сколько брал и сколько должен; sponsor: сколько раздарил; bribe: сколько ушло на взятки и сколько их было */
export type AwardKind = 'fish' | 'bluff' | 'debt' | 'sponsor' | 'bribe';
export interface Award { kind: AwardKind; playerId: string; name: string; character: string; value: number; extra: number }
export interface ResultsView { id: number; awards: Award[] }

/** Взятка дилеру: процент банка, но не меньше минимума. До флопа не берёт, а чем ближе к концу раздачи, тем подсказка ценнее */
export const BRIBE_PERCENT: Partial<Record<Phase, number>> = { flop: 20, turn: 35, river: 50 };
export const BRIBE_MIN = 200;

/** Отношение Хомуры к игроку: от «бесит» до «дере-дере» */
export type Mood = -2 | -1 | 0 | 1 | 2;

/** Врезка на олл-ин: сервер на это время придерживает следующие карты */
export const CUTIN_MS = 1500;
export const CUTIN_QUEUE = 4; // сколько врезок подряд показываем, остальные пропускаем
/** Сцены к комбинациям на вскрытии, сколько идёт каждая. Ключ — handRank, сцены в том же порядке, что в COMBOS (combo.tsx) */
export const COMBO_MS: Record<number, number[]> = { 0: [2400], 1: [2400], 2: [3700, 4500], 3: [5600], 4: [6700], 5: [3800], 6: [4500], 7: [5000], 8: [6500], 9: [7000] };
/** С какой комбинации сервер ждёт конца сцены. Сцены слабее помещаются в обычную паузу после вскрытия */
export const COMBO_WAIT_FROM = 3;
/** Номер сцены в этой раздаче: если их несколько, они чередуются, у всех за столом одинаково */
export const comboIndex = (rank: number, handNo: number) => handNo % COMBO_MS[rank].length;
export const comboMs = (rank: number, handNo: number) => COMBO_MS[rank][comboIndex(rank, handNo)];
/** Сначала видно, как открылись карты, и только потом врезка */
export const COMBO_LEAD_MS = 600;
/** Куш идёт после сцены комбинации: пауза на подготовку и сама сцена. Короткая — когда все сбросили и вскрытия не было */
export const WIN_LEAD_MS = 400, WIN_MS = 5750, WIN_QUICK_MS = 3500;

export const TRACK_COST = 1000;
export const TRACK_MAX_SEC = 180;
export const TRACK_QUEUE = 10;

export interface TrackView {
  id: number;
  videoId: string;
  title: string;
  by: string;
  byId: string;
  /** по часам сервера; 0 — ещё в очереди */
  startedAt: number;
  endsAt: number;
}

export interface TableView {
  code: string;
  hostId: string;
  meId: string;
  settings: Settings;
  started: boolean;
  /** хост остановил игру: таймеры стоят, ходить нельзя */
  paused: boolean;
  phase: Phase;
  handNo: number;
  button: number;
  board: Card[];
  pot: number;
  currentBet: number;
  toAct: number | null;
  deadline: number | null;
  serverNow: number;
  isBombPot: boolean;
  gamble: GambleView | null;
  /** куш: у победителя этой раздачи большой выигрыш. quick — все сбросили, вскрытия не было */
  bigWin: { playerId: string; quick: boolean } | null;
  results: ResultsView | null;
  seats: (SeatView | null)[];
  me: MyView | null;
  track: TrackView | null;
  queue: TrackView[];
}

/** Что Хомура делает после реплики: радуется, краснеет, косится или зевает */
export type DealerFace = 'hop' | 'blush' | 'sideEye' | 'yawn';

export interface LogEntry {
  id: number;
  kind: 'dealer' | 'chat' | 'system';
  author?: string;
  /** только у реплик дилера */
  face?: DealerFace;
  text: string;
  ts: number;
}

export type ActionType = 'fold' | 'check' | 'call' | 'raise' | 'allin';

export interface ActionMsg {
  type: ActionType;
  amount?: number; // для raise — «рейз ДО» суммы
}

export type Ack = { ok: true; code?: string } | { ok: false; error: string };

/** WebRTC-сигналинг для вебок: сервер просто пересылает между игроками комнаты */
export interface SignalMsg {
  to: string;
  from?: string;
  data: { type: 'offer' | 'answer'; sdp: string } | { type: 'ice'; candidate: unknown } | { type: 'hd' };
}

export const MAX_SEATS = 8;
