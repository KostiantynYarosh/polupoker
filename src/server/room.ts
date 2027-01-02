import {
  BRIBE_MIN, BRIBE_PERCENT, COMBO_LEAD_MS, COMBO_WAIT_FROM, comboMs, CUTIN_MS, CUTIN_QUEUE, DEBT_PERCENT, DEFAULT_SETTINGS, GAMBLE_BACK, MAX_SEATS, TRACK_COST, TRACK_MAX_SEC, TRACK_QUEUE, WIN_LEAD_MS, WIN_MS, WIN_QUICK_MS,
  type ActionMsg, type Award, type Card, type GambleView, type JokerColor, type LogEntry, type Mood, type Phase, type ResultsView, type SeatView,
  type Settings, type TableView, type TrackView,
} from '../shared/types';
import { cardName } from '../shared/cards';
import { BOT_CHARACTER, DEALER_NAME } from '../shared/characters';
import { newDeck, rankOf } from './cards';
import { bestHand, comboCards, compareScores, roughStrength, type HandResult } from './evaluator';
import { dealerFace, dealerLine, moodLine, type DealerEvent } from './dealer';
import { DEALS, DEBTOR_LIE, FEELINGS, GREED, MOOD_LIMIT, moodOf, type Feeling } from './mood';

type Timer = ReturnType<typeof setTimeout>;

/** Таймер раздачи, который умеет замирать на паузе */
interface Step { run: () => void; due: number; left: number; handle: Timer | null }

interface Seat {
  playerId: string;
  name: string;
  character: string;
  isBot: boolean;
  connected: boolean;
  camOn: boolean;
  stack: number;
  debt: number;
  hole: Card[];
  revealIdx: number | null;
  leakIdx: number | null; // карта, которую Хомура открыла всем за взятку
  inHand: boolean;
  folded: boolean;
  allIn: boolean;
  bet: number; // на текущей улице
  totalBet: number; // за всю раздачу
  acted: boolean;
  /** ставка, на которую игрок уже ответил на этой улице; null — ещё не ходил */
  answered: number | null;
  lastAction: string | null;
  showCards: boolean;
  lossStreak: number;
  won: number;
  leaving: boolean;
  autoCall: boolean; // время вышло — уравнять, а не сбросить
}

/** Что человек натворил за вечер. Переживает и выход из-за стола, и «начать заново» */
interface Tally { name: string; character: string; hands: number; net: number; bluffs: number; bestBluff: number; borrowed: number; gifted: number; bribes: number; bribed: number }

/** Как Хомура относится к человеку. got — сколько очков за что уже набежало в раздаче hand */
interface Heart { score: number; mood: Mood; hand: number; got: Partial<Record<Feeling, number>>; stingy: number }

export interface RoomHooks {
  onChange(): void;
  onLog(entry: LogEntry): void;
}

const BETTING: ReadonlySet<Phase> = new Set(['preflop', 'flop', 'turn', 'river']);
const NEXT_STREET: Partial<Record<Phase, Phase>> = { preflop: 'flop', flop: 'turn', turn: 'river' };
const LUCKY_NAME = 'быбыб';
const BOT_NAMES = ['Бака-бот', 'Нэко-бот', 'Сэмпай-бот', 'Тян-3000', 'Рыбка-бот', 'Сугой-бот', 'Кавай-бот'];

/** Состояние игрока на начало раздачи; карты (hole) каждому нужен свой массив */
const FRESH = {
  revealIdx: null, leakIdx: null, inHand: false, folded: false, allIn: false,
  bet: 0, totalBet: 0, acted: false, answered: null, lastAction: null, showCards: false, won: 0,
};

export class UserError extends Error {}

export class Room {
  hostId: string;
  settings: Settings = { ...DEFAULT_SETTINGS };
  seats: (Seat | null)[] = Array(MAX_SEATS).fill(null);
  started = false;
  paused = false;
  phase: Phase = 'waiting';
  handNo = 0;
  button = -1;
  board: Card[] = [];
  currentBet = 0;
  minRaise = 0;
  toAct: number | null = null;
  deadline: number | null = null;
  isBombPot = false;
  log: LogEntry[] = [];
  lastActivity = Date.now();

  private gamble: (GambleView & { red: number }) | null = null;
  private deck: Card[] = [];
  private bbIdx = -1;
  private hands = new Map<number, HandResult>();
  private timer: Step | null = null;
  private botTimer: Step | null = null;
  private logId = 0;
  private botCounter = 0;
  /** фишки и долги тех, кто вышел: вернутся — получат ровно то, с чем ушли */
  private ledger = new Map<string, { stack: number; debt: number }>();
  /** refund — вернуть ли фишки, если трек не включится: после «начать заново» возвращать уже нечего */
  /** кто кого и какую карту купил в этой раздаче */
  private whispers = new Map<string, { playerId: string; card: Card }>();
  private tallies = new Map<string, Tally>();
  private hearts = new Map<string, Heart>();
  private lookUntil = 0; // до какого времени стол рассматривает, чем кончилась раздача
  private cutUntil = 0; // до какого времени на экранах идут врезки
  private bigWin: TableView['bigWin'] = null;
  private average = 0; // средний стек в начале раздачи, по нему видно, большой ли выигрыш
  private results: ResultsView | null = null;
  private resultsId = 0;
  private track: (TrackView & { measured?: boolean; refund?: boolean }) | null = null;
  private queue: (TrackView & { refund?: boolean })[] = [];
  private trackId = 0;
  private musicTimer: Timer | null = null;

  constructor(public readonly code: string, hostId: string, private hooks: RoomHooks) {
    this.hostId = hostId;
  }

  // ───────────────────────── игроки ─────────────────────────

  seatOf(playerId: string): number {
    return this.seats.findIndex((s) => s?.playerId === playerId);
  }

  /** Чьи картинки ещё нужны: сидящих за столом и попавших в итоги вечера */
  characters(): string[] {
    return [...this.seats.flatMap((s) => (s ? [s.character] : [])), ...[...this.tallies.values()].map((t) => t.character)];
  }

  addPlayer(playerId: string, name: string, character: string, isBot = false): number {
    const existing = this.seatOf(playerId);
    if (existing >= 0) {
      const s = this.seats[existing]!;
      s.name = name;
      s.character = character;
      s.leaving = false;
      this.changed();
      return existing;
    }
    const free = this.seats.findIndex((s) => s === null);
    if (free < 0) throw new UserError('Стол полон (8 мест)');
    const back = this.ledger.get(playerId);
    this.ledger.delete(playerId);
    this.seats[free] = {
      playerId, name, character, isBot,
      connected: true, camOn: false,
      stack: back?.stack ?? this.settings.startingStack, debt: back?.debt ?? 0,
      hole: [], revealIdx: null, leakIdx: null, inHand: false, folded: false, allIn: false,
      bet: 0, totalBet: 0, acted: false, answered: null, lastAction: null, showCards: false,
      lossStreak: 0, won: 0, leaving: false, autoCall: false,
    };
    if (back) this.system(`${name} снова за столом. Фишек ${back.stack}${back.debt ? `, долг ${back.debt}` : ''}`);
    else if (!isBot) this.dealer('join', { name });
    this.ensureHost();
    this.changed();
    this.maybeStart();
    return free;
  }

  /** Освобождаем место, но запоминаем, с чем человек ушёл */
  private vacate(i: number) {
    const s = this.seats[i];
    if (s && !s.isBot) this.ledger.set(s.playerId, { stack: s.stack, debt: s.debt });
    this.seats[i] = null;
  }

  removePlayer(playerId: string) {
    const i = this.seatOf(playerId);
    if (i < 0) return;
    const s = this.seats[i]!;
    const activeHand = s.inHand && !s.folded && (this.phase === 'reveal' || BETTING.has(this.phase));
    if (activeHand) {
      s.leaving = true;
      if (this.toAct === i) {
        this.applyAction(i, { type: 'fold' });
      } else {
        s.folded = true;
        s.lastAction = 'Ушёл';
        if (this.phase === 'reveal') this.checkRevealDone();
        else this.recheckAfterExternalFold();
      }
    } else if (s.inHand && this.phase !== 'waiting') {
      s.leaving = true; // его ставки ещё в банке, место освободим со следующей раздачей
      if (this.gamble?.playerId === playerId && this.gamble.stage !== 'done') this.endGamble(1500);
    } else {
      this.vacate(i);
    }
    this.ensureHost();
    this.changed();
  }

  setConnected(playerId: string, connected: boolean) {
    const s = this.seats[this.seatOf(playerId)];
    if (!s) return;
    s.connected = connected;
    if (!connected) s.camOn = false;
    this.changed();
  }

  setAutoCall(playerId: string, on: boolean) {
    const s = this.seats[this.seatOf(playerId)];
    if (!s) return;
    s.autoCall = on;
    this.changed();
  }

  setCam(playerId: string, on: boolean) {
    const s = this.seats[this.seatOf(playerId)];
    if (!s) return;
    s.camOn = on;
    this.changed();
  }

  humansConnected(): number {
    return this.seats.filter((s) => s && !s.isBot && s.connected).length;
  }

  hasHumans(): boolean {
    return this.seats.some((s) => s && !s.isBot);
  }

  private ensureHost() {
    const host = this.seats[this.seatOf(this.hostId)];
    if (host && !host.leaving) return;
    const next = this.seats.find((s) => s && !s.isBot && !s.leaving);
    this.hostId = next?.playerId ?? '';
  }

  private requireRunning() {
    if (this.paused) throw new UserError('Игра на паузе');
  }

  private requireHost(playerId: string) {
    if (playerId !== this.hostId) throw new UserError('Это может только хост стола');
  }

  // ───────────────────────── хост ─────────────────────────

  start(byId: string) {
    this.requireHost(byId);
    this.requireRunning();
    if (this.seats.filter(Boolean).length < 2) throw new UserError('Нужно минимум 2 игрока (можно добавить бота)');
    this.started = true;
    if (this.phase === 'waiting') this.startHand();
  }

  /** Стол замирает прямо посреди раздачи: таймеры стоят, ходы не принимаются */
  pause(byId: string) {
    this.requireHost(byId);
    if (!this.started) throw new UserError('Игра ещё не началась');
    if (this.paused) return;
    this.paused = true;
    for (const t of [this.timer, this.botTimer]) {
      if (!t?.handle) continue;
      clearTimeout(t.handle);
      t.handle = null;
      t.left = Math.max(0, t.due - Date.now());
    }
    this.dealer('pause');
    this.changed();
  }

  /** Снять паузу может хост, а если он пропал со связи — любой за столом, иначе игра зависла бы навсегда */
  resume(byId: string) {
    const host = this.seats[this.seatOf(this.hostId)];
    if (this.seatOf(byId) < 0 || host?.connected) this.requireHost(byId);
    if (!this.paused) return;
    this.paused = false;
    this.results = null;
    // на ход и на выбор карты снова полное время: после перерыва надо вспомнить, что было
    if (this.timer && this.deadline !== null) {
      this.timer.left = (this.gamble ? this.settings.gambleTime : this.phase === 'reveal' ? this.settings.revealTime : this.settings.turnTime) * 1000;
      this.deadline = Date.now() + this.timer.left;
    }
    for (const t of [this.timer, this.botTimer]) if (t) this.arm(t);
    this.dealer('resume');
    this.changed();
    this.maybeStart();
  }

  /** Всё с чистого листа: те же люди и настройки, фишки по стартовому стеку, долгов нет, игра ждёт хоста */
  restart(byId: string) {
    this.requireHost(byId);
    this.clearTimers();
    this.started = false;
    this.paused = false;
    this.results = null;
    this.phase = 'waiting';
    this.handNo = 0;
    this.button = -1;
    this.bbIdx = -1;
    this.board = [];
    this.hands.clear();
    this.currentBet = 0;
    this.minRaise = 0;
    this.toAct = null;
    this.deadline = null;
    this.isBombPot = false;
    this.gamble = null;
    this.whispers.clear();
    this.seats.forEach((s, i) => {
      if (s?.leaving) this.seats[i] = null;
      else if (s) Object.assign(s, FRESH, { hole: [], stack: this.settings.startingStack, debt: 0, lossStreak: 0 });
    });
    this.ledger.clear();
    this.hearts.clear();
    for (const t of [this.track, ...this.queue]) if (t) t.refund = false;
    this.ensureHost();
    this.dealer('restart', { amount: this.settings.startingStack });
    this.changed();
  }

  addBot(byId: string) {
    this.requireHost(byId);
    const name = BOT_NAMES[this.botCounter++ % BOT_NAMES.length];
    this.addPlayer(`bot-${this.code}-${this.botCounter}`, name, BOT_CHARACTER, true);
  }

  kick(byId: string, targetId: string) {
    this.requireHost(byId);
    if (targetId === byId) throw new UserError('Себя кикнуть нельзя, просто выйди');
    this.removePlayer(targetId);
  }

  updateSettings(byId: string, patch: Partial<Settings>) {
    this.requireHost(byId);
    const n = (v: unknown, min: number, max: number, def: number) => {
      const x = Math.floor(Number(v));
      return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def;
    };
    const s = { ...this.settings };
    if (patch.startingStack !== undefined) s.startingStack = n(patch.startingStack, 100, 1_000_000, s.startingStack);
    if (patch.bigBlind !== undefined) s.bigBlind = n(patch.bigBlind, 2, 100_000, s.bigBlind);
    if (patch.smallBlind !== undefined) s.smallBlind = n(patch.smallBlind, 1, 100_000, s.smallBlind);
    if (s.smallBlind >= s.bigBlind) s.smallBlind = Math.max(1, Math.floor(s.bigBlind / 2));
    if (patch.turnTime !== undefined) s.turnTime = n(patch.turnTime, 5, 300, s.turnTime);
    if (patch.revealTime !== undefined) s.revealTime = n(patch.revealTime, 3, 60, s.revealTime);
    if (patch.gambleOffer !== undefined) s.gambleOffer = n(patch.gambleOffer, 3, 60, s.gambleOffer);
    if (patch.gambleTime !== undefined) s.gambleTime = n(patch.gambleTime, 5, 60, s.gambleTime);
    if (patch.halfMode !== undefined) s.halfMode = Boolean(patch.halfMode);
    if (patch.sevenDeuceBounty !== undefined) s.sevenDeuceBounty = n(patch.sevenDeuceBounty, 0, 100, s.sevenDeuceBounty);
    if (patch.bombPotEvery !== undefined) s.bombPotEvery = n(patch.bombPotEvery, 0, 100, s.bombPotEvery);
    this.settings = s;
    this.system('Хост поменял настройки стола (применятся со следующей раздачи)');
    this.changed();
  }

  // ───────────────────────── раздача ─────────────────────────

  private maybeStart() {
    if (!this.started || this.phase !== 'waiting' || this.timer) return;
    this.timer = this.later(1500, () => {
      this.timer = null;
      if (this.phase === 'waiting') this.startHand();
    });
  }

  /** Раздаём по одной карте по кругу, начиная слева от баттона */
  private dealHoles() {
    for (const s of this.seats) if (s) s.hole = [];
    for (let round = 0; round < 2; round++) {
      let i = this.button;
      for (let k = 0; k < MAX_SEATS; k++) {
        i = (i + 1) % MAX_SEATS;
        const s = this.seats[i];
        if (s?.inHand) s.hole.push(this.deck.pop()!);
      }
    }
  }

  /** Будет ли у игрока строго лучшая рука, если все дойдут до ривера */
  private winsByRiver(p: Seat): boolean {
    const board = this.deck.slice(-5);
    const mine = bestHand([...p.hole, ...board]).score;
    return this.seats.every((s) => !s?.inHand || s === p || compareScores(mine, bestHand([...s.hole, ...board]).score) > 0);
  }

  private startHand() {
    this.clearTimers();
    this.seats.forEach((s, i) => { if (s?.leaving) this.vacate(i); });
    this.ensureHost();

    const eligible = this.seats.filter((s) => s && s.stack > 0).length;
    for (const s of this.seats) {
      if (!s) continue;
      Object.assign(s, FRESH, { hole: [] });
    }
    this.board = [];
    this.gamble = null;
    this.bigWin = null;
    this.whispers.clear();
    this.hands.clear();
    this.toAct = null;
    this.deadline = null;

    if (!this.started || eligible < 2) {
      this.phase = 'waiting';
      this.changed();
      return;
    }

    this.handNo++;
    for (const s of this.seats) if (s && s.stack > 0) s.inHand = true;
    this.average = this.seats.reduce((sum, s) => sum + (s?.stack ?? 0), 0) / eligible;
    this.button = this.nextIdx(this.button, (s) => s.inHand);
    this.deck = newDeck();
    const { bigBlind: bb, smallBlind } = this.settings;
    this.minRaise = bb;
    this.currentBet = 0;
    this.isBombPot = this.settings.bombPotEvery > 0 && this.handNo % this.settings.bombPotEvery === 0;

    if (this.isBombPot) {
      for (const s of this.seats) {
        if (!s?.inHand) continue;
        const ante = Math.min(s.stack, bb * 2);
        s.stack -= ante;
        s.totalBet += ante;
        if (s.stack === 0) s.allIn = true;
      }
      this.dealer('bombPot');
    } else {
      const inHandCount = this.seats.filter((s) => s?.inHand).length;
      const sb = inHandCount === 2 ? this.button : this.nextIdx(this.button, (s) => s.inHand);
      const bbI = this.nextIdx(sb, (s) => s.inHand);
      this.put(this.seats[sb]!, Math.min(smallBlind, this.seats[sb]!.stack));
      this.put(this.seats[bbI]!, Math.min(bb, this.seats[bbI]!.stack));
      this.bbIdx = bbI;
      this.currentBet = bb;
      if (Math.random() < 0.25) this.dealer('handStart');
    }

    this.dealHoles();
    // Подкрутка: игроку с этим ником колода всегда ложится на победу к риверу
    const lucky = this.seats.find((s) => s?.inHand && !s.isBot && s.name.trim().toLowerCase() === LUCKY_NAME);
    for (let i = 0; lucky && i < 1000 && !this.winsByRiver(lucky); i++) {
      this.deck = newDeck();
      this.dealHoles();
    }

    if (this.settings.halfMode) {
      this.phase = 'reveal';
      for (const s of this.seats) if (s?.inHand && s.isBot) s.revealIdx = this.botRevealChoice(s);
      if (this.handNo === 1 || Math.random() < 0.15) this.dealer('reveal');
      this.deadline = Date.now() + this.settings.revealTime * 1000;
      this.timer = this.later(this.settings.revealTime * 1000, () => this.finishReveal());
      this.changed();
      this.checkRevealDone();
    } else {
      this.afterDeal();
    }
  }

  reveal(playerId: string, idx: number) {
    this.requireRunning();
    const s = this.seats[this.seatOf(playerId)];
    if (this.phase !== 'reveal' || !s?.inHand || s.folded) throw new UserError('Сейчас не время открывать карту');
    if (s.revealIdx !== null) throw new UserError('Ты уже выбрал(а)');
    if (idx !== 0 && idx !== 1) throw new UserError('Неверная карта');
    s.revealIdx = idx;
    this.changed();
    this.checkRevealDone();
  }

  private checkRevealDone() {
    const pending = this.seats.some((s) => s?.inHand && !s.folded && s.revealIdx === null);
    if (!pending) this.finishReveal();
  }

  private finishReveal() {
    if (this.phase !== 'reveal') return;
    this.clearTimers();
    for (const s of this.seats) {
      if (s?.inHand && s.revealIdx === null) s.revealIdx = Math.random() < 0.5 ? 0 : 1;
    }
    this.afterDeal();
  }

  private afterDeal() {
    if (this.isBombPot) {
      this.board.push(this.deck.pop()!, this.deck.pop()!, this.deck.pop()!);
      this.startStreet('flop');
    } else {
      this.startStreet('preflop');
    }
  }

  private startStreet(phase: Phase) {
    this.phase = phase;
    if (phase !== 'preflop') {
      for (const s of this.seats) {
        if (!s?.inHand) continue;
        s.bet = 0;
        s.acted = false;
        s.answered = null;
        if (!s.folded && !s.allIn) s.lastAction = null;
      }
      this.currentBet = 0;
      this.minRaise = this.settings.bigBlind;
    }
    this.promptFrom(phase === 'preflop' ? this.bbIdx : this.button);
  }

  private live(): Seat[] {
    return this.seats.filter((s): s is Seat => !!s && s.inHand && !s.folded);
  }

  private needsAction(s: Seat) {
    return s.inHand && !s.folded && !s.allIn && (!s.acted || s.bet < this.currentBet);
  }

  /**
   * Рейз доступен, если игрок ещё не ходил на этой улице или с его хода ставка выросла хотя бы
   * на полный рейз: короткий олл-ин торговлю заново не открывает. И должен остаться соперник с фишками.
   */
  private mayRaise(s: Seat): boolean {
    if (s.stack <= this.currentBet - s.bet) return false;
    if (!this.live().some((o) => o !== s && !o.allIn)) return false;
    return s.answered === null || this.currentBet - s.answered >= this.minRaise;
  }

  private roundComplete(): boolean {
    const actors = this.live().filter((s) => !s.allIn);
    if (actors.length === 0) return true;
    if (actors.length === 1 && actors[0].bet >= this.currentBet) return true;
    return actors.every((s) => s.acted && s.bet === this.currentBet);
  }

  private promptFrom(from: number) {
    this.clearTimers();
    if (this.live().length <= 1) return this.winUncontested();
    if (this.roundComplete()) return this.endRound();

    const i = this.nextIdx(from, (s) => this.needsAction(s));
    this.toAct = i;
    const turnMs = this.settings.turnTime * 1000;
    this.deadline = Date.now() + turnMs;
    const hand = this.handNo;
    this.timer = this.later(turnMs, () => this.onTimeout(hand, i));
    const s = this.seats[i]!;
    if (s.isBot) {
      this.botTimer = this.later(700 + Math.random() * 1500 + this.cutLeft(), () => this.botAct(hand, i));
    }
    this.changed();
  }

  private recheckAfterExternalFold() {
    if (!BETTING.has(this.phase) || this.toAct === null) return;
    if (this.live().length <= 1) {
      this.clearTimers();
      this.winUncontested();
    }
  }

  private onTimeout(hand: number, i: number) {
    if (this.handNo !== hand || this.toAct !== i) return;
    const s = this.seats[i];
    if (!s) return;
    const toCall = this.currentBet - s.bet;
    // авто-колл спасает забывчивых, но не ставит за них больше половины фишек и не играет за тех, кто пропал со связи
    const call = toCall > 0 && s.autoCall && s.connected && toCall * 2 <= s.stack;
    this.dealer(call ? 'autoCall' : 'timeout', { name: s.name }, s);
    this.applyAction(i, { type: toCall <= 0 ? 'check' : call ? 'call' : 'fold' });
  }

  act(playerId: string, msg: ActionMsg) {
    this.requireRunning();
    if (!BETTING.has(this.phase) || this.toAct === null) throw new UserError('Сейчас не твой ход');
    if (this.seats[this.toAct]?.playerId !== playerId) throw new UserError('Сейчас не твой ход');
    this.applyAction(this.toAct, msg);
  }

  private applyAction(i: number, msg: ActionMsg): void {
    const s = this.seats[i]!;
    const toCall = this.currentBet - s.bet;
    switch (msg.type) {
      case 'fold':
        s.folded = true;
        s.lastAction = s.leaving ? 'Ушёл' : 'Фолд';
        break;
      case 'check':
        if (toCall > 0) throw new UserError('Чек нельзя — надо уравнять ставку');
        s.lastAction = 'Чек';
        break;
      case 'call':
        if (toCall <= 0) { s.lastAction = 'Чек'; break; }
        this.put(s, Math.min(toCall, s.stack));
        s.lastAction = s.allIn ? 'Олл-ин' : 'Колл';
        if (s.allIn) this.cutIn();
        break;
      case 'raise': {
        const to = Math.floor(Number(msg.amount));
        if (!Number.isFinite(to)) throw new UserError('Неверная сумма');
        if (to >= s.bet + s.stack) return this.applyAction(i, { type: 'allin' });
        if (!this.mayRaise(s)) throw new UserError('Рейз сейчас недоступен, можно только уравнять');
        const minTo = this.currentBet + this.minRaise;
        if (to < minTo) throw new UserError(`Минимальный рейз — до ${minTo}`);
        const isBet = this.currentBet === 0;
        this.minRaise = to - this.currentBet;
        this.currentBet = to;
        this.put(s, to - s.bet);
        this.reopen(i);
        s.lastAction = isBet ? `Бет ${to}` : `Рейз до ${to}`;
        break;
      }
      case 'allin': {
        const to = s.bet + s.stack;
        if (to > this.currentBet && !this.mayRaise(s)) throw new UserError('Рейз сейчас недоступен, можно только уравнять');
        this.put(s, s.stack);
        if (to > this.currentBet) {
          const inc = to - this.currentBet;
          this.currentBet = to;
          // полный рейз открывает торговлю заново, короткий олл-ин — только требует доставить
          if (inc >= this.minRaise) {
            this.minRaise = inc;
            this.reopen(i);
          }
        }
        s.lastAction = 'Олл-ин';
        this.cutIn();
        this.dealer('allIn', { name: s.name }, s);
        break;
      }
      default:
        throw new UserError('Неизвестное действие');
    }
    s.acted = true;
    s.answered = this.currentBet;
    this.promptFrom(i);
  }

  /** На экранах пошла врезка «олл-ин»: карты, боты и новая раздача её дождутся */
  private cutIn() {
    this.cutUntil = Date.now() + Math.min(this.cutLeft() + CUTIN_MS, CUTIN_MS * CUTIN_QUEUE);
  }

  /** Врезка с комбинацией победителя: время на рассматривание и на «Красное-чёрное» пойдёт после неё */
  private cutCombo() {
    const top = Math.max(-1, ...this.seats.map((s, i) => (s && s.won > 0 ? this.handRank(i) ?? -1 : -1)));
    if (top >= (this.bigWin ? 0 : COMBO_WAIT_FROM)) this.cutUntil = Date.now() + this.cutLeft() + COMBO_LEAD_MS + comboMs(top, this.handNo);
  }

  /** 0 — старшая карта … 8 — стрит-флеш, 9 — роял-флеш */
  private handRank(i: number): number | null {
    const h = this.hands.get(i);
    return h ? (h.category === 8 && h.score[1] === 14 ? 9 : h.category) : null;
  }

  private cutLeft() {
    return Math.max(0, this.cutUntil - Date.now());
  }

  private put(s: Seat, amount: number) {
    s.stack -= amount;
    s.bet += amount;
    s.totalBet += amount;
    if (s.stack === 0) s.allIn = true;
  }

  private reopen(raiserIdx: number) {
    this.seats.forEach((s, j) => { if (s && j !== raiserIdx && !s.folded && !s.allIn) s.acted = false; });
  }

  private endRound() {
    this.clearTimers();
    this.toAct = null;
    this.deadline = null;
    const runout = this.live().filter((s) => !s.allIn).length <= 1;
    if (runout) for (const s of this.live()) s.showCards = true;

    const next = NEXT_STREET[this.phase];
    if (!next) return this.showdown();
    this.changed();
    const hand = this.handNo;
    this.timer = this.later((runout ? 1600 : 700) + this.cutLeft(), () => {
      this.timer = null;
      if (this.handNo !== hand) return;
      const n = next === 'flop' ? 3 : 1;
      for (let k = 0; k < n; k++) this.board.push(this.deck.pop()!);
      this.startStreet(next);
    });
  }

  private refundUncalled() {
    const inv = this.seats.filter((s): s is Seat => !!s && s.inHand).sort((a, b) => b.totalBet - a.totalBet);
    if (inv.length < 2) return;
    const diff = inv[0].totalBet - inv[1].totalBet;
    if (diff <= 0) return;
    inv[0].totalBet -= diff;
    inv[0].bet = Math.max(0, inv[0].bet - diff);
    inv[0].stack += diff;
  }

  private winUncontested() {
    this.clearTimers();
    this.refundUncalled();
    const w = this.live()[0];
    const total = this.seats.reduce((sum, s) => sum + (s?.totalBet ?? 0), 0);
    w.stack += total;
    w.won = total;
    // блеф: последним поставил сам, все сбросили, а в руке пусто
    const weak = roughStrength(w.hole, this.board) < (this.board.length ? 0.3 : 0.55);
    if (!w.isBot && weak && /^(Бет|Рейз|Олл-ин)/.test(w.lastAction ?? '')) {
      const t = this.tally(w);
      t.bluffs++;
      t.bestBluff = Math.max(t.bestBluff, total);
    }
    this.dealer('winFold', { name: w.name, amount: total }, w);
    this.finishHand(false);
  }

  private buildPots(): { amount: number; eligible: number[] }[] {
    const contrib = this.seats
      .map((s, i) => ({ s, i }))
      .filter((x): x is { s: Seat; i: number } => !!x.s && x.s.inHand && x.s.totalBet > 0);
    const levels = [...new Set(contrib.map((x) => x.s.totalBet))].sort((a, b) => a - b);
    const pots: { amount: number; eligible: number[] }[] = [];
    let prev = 0;
    for (const level of levels) {
      const amount = contrib.reduce((sum, x) => sum + Math.min(x.s.totalBet, level) - Math.min(x.s.totalBet, prev), 0);
      const eligible = contrib.filter((x) => !x.s.folded && x.s.totalBet >= level).map((x) => x.i);
      prev = level;
      if (amount === 0) continue;
      const last = pots[pots.length - 1];
      if (eligible.length === 0 || (last && last.eligible.join() === eligible.join())) {
        if (last) last.amount += amount;
        else pots.push({ amount, eligible });
      } else {
        pots.push({ amount, eligible });
      }
    }
    return pots;
  }

  private showdown() {
    this.clearTimers();
    this.phase = 'showdown';
    this.toAct = null;
    this.deadline = null;
    this.refundUncalled();

    this.seats.forEach((s, i) => {
      if (s?.inHand && !s.folded) {
        s.showCards = true;
        this.hands.set(i, bestHand([...s.hole, ...this.board]));
      }
    });

    const dist = (i: number) => (i - this.button - 1 + MAX_SEATS) % MAX_SEATS;
    for (const pot of this.buildPots()) {
      let best: number[] | null = null;
      let winners: number[] = [];
      for (const i of pot.eligible) {
        const h = this.hands.get(i)!;
        const c = best ? compareScores(h.score, best) : 1;
        if (c > 0) { best = h.score; winners = [i]; }
        else if (c === 0) winners.push(i);
      }
      winners.sort((a, b) => dist(a) - dist(b));
      const share = Math.floor(pot.amount / winners.length);
      let rem = pot.amount - share * winners.length;
      for (const w of winners) {
        const s = this.seats[w]!;
        const amt = share + (rem-- > 0 ? 1 : 0);
        s.stack += amt;
        s.won += amt;
      }
    }

    this.seats.forEach((s, i) => {
      if (s && s.won > 0 && this.hands.has(i)) {
        this.dealer('winShowdown', { name: s.name, amount: s.won, hand: this.hands.get(i)!.name }, s);
      }
    });

    // бэд-бит: проигравший с сетом или лучше
    const losers = this.seats
      .map((s, i) => ({ s, i, h: this.hands.get(i) }))
      .filter((x) => x.s && x.h && x.s.won === 0 && x.h.category >= 3)
      .sort((a, b) => compareScores(b.h!.score, a.h!.score));
    if (losers[0]) {
      this.dealer('badBeat', { name: losers[0].s!.name, hand: losers[0].h!.name });
    }

    this.finishHand(true);
    this.changed();
  }

  private finishHand(wasShowdown: boolean) {
    this.phase = 'showdown';
    this.toAct = null;
    this.deadline = null;
    const bb = this.settings.bigBlind;

    // баунти за 7-2
    if (this.settings.sevenDeuceBounty > 0) {
      for (const w of this.seats) {
        if (!w || w.won <= 0) continue;
        const r = w.hole.map(rankOf).sort((a, b) => a - b);
        if (r[0] !== 2 || r[1] !== 7) continue;
        const bounty = this.settings.sevenDeuceBounty * bb;
        for (const p of this.seats) {
          if (!p || p === w || !p.inHand) continue;
          const pay = Math.min(p.stack, bounty);
          p.stack -= pay;
          w.stack += pay;
          if (!p.isBot) this.tally(p).net -= pay;
          if (!w.isBot) this.tally(w).net += pay;
        }
        w.showCards = true;
        this.dealer('sevenDeuce', { name: w.name, amount: bounty });
      }
    }

    let took = 0; // сколько из выигрыша ушло в долг
    for (const s of this.seats) {
      if (!s?.inHand) continue;
      const sawShowdown = wasShowdown && !s.folded;
      if (!s.isBot) { const t = this.tally(s); t.hands++; t.net += s.won - s.totalBet; }
      if (s.won > 0) {
        s.lossStreak = 0;
        const before = s.stack;
        if (s.debt > 0) this.payDebt(s, Math.floor((s.won * DEBT_PERCENT) / 100), 'autopay');
        took = before - s.stack;
      } else if (s.totalBet > bb || sawShowdown) {
        s.lossStreak++;
        if (s.lossStreak === 3) this.dealer('tilt', { name: s.name });
      }
      if (s.stack === 0) {
        this.dealer('bust', { name: s.name }, s);
      }
      if (!s.isBot && ++this.heart(s).stingy >= GREED.hands && s.stack >= this.settings.startingStack * GREED.stacks) this.feel(s, 'greed');
    }

    // победитель один: можно рискнуть всем выигрышем
    const winners = this.seats.filter((s): s is Seat => !!s && s.won > 0);
    const w = winners[0];
    // куш: чистыми не меньше 60% среднего стека за столом и не меньше 30 больших блайндов
    const net = (s: Seat) => s.won - s.totalBet, top = [...winners].sort((a, b) => net(b) - net(a))[0];
    if (top && net(top) >= Math.max(this.average * 0.6, bb * 30)) this.bigWin = { playerId: top.playerId, quick: !wasShowdown };
    if (winners.length === 1 && !w.isBot && !w.leaving && w.connected && w.won - took > 0) {
      this.gamble = { playerId: w.playerId, stage: 'offer', stake: w.won - took, pick: null, color: null, red: Math.random() < 0.5 ? 0 : 1, win: false, paid: 0 };
    }

    this.changed();
    if (wasShowdown) this.cutCombo();
    // успеть рассмотреть, чем кончилось; после куша стол виден ещё чуть-чуть, а на «Красное-чёрное» времени больше
    const show = this.bigWin && WIN_LEAD_MS + (this.bigWin.quick ? WIN_QUICK_MS : WIN_MS);
    const look = (show ? show + (this.gamble ? 3000 : 1500) : wasShowdown ? 6500 : 3500) + this.cutLeft();
    this.lookUntil = Date.now() + look;
    this.nextHandIn(this.gamble ? Math.max(look, this.settings.gambleOffer * 1000 + this.cutLeft()) : look);
  }

  private nextHandIn(ms: number) {
    this.clearTimers();
    const hand = this.handNo;
    this.timer = this.later(ms, () => {
      this.timer = null;
      if (this.handNo === hand) this.startHand();
    });
  }

  // ───────────────────────── взятка дилеру ─────────────────────────

  private pot() {
    return this.seats.reduce((sum, s) => sum + (s?.totalBet ?? 0), 0);
  }

  private bribeCost(s: Seat) {
    return Math.round(Math.max(BRIBE_MIN, (this.pot() * (BRIBE_PERCENT[this.phase] ?? 0)) / 100) * DEALS[this.moodFor(s)].price);
  }

  /** Видит ли эту карту игрока весь стол */
  private isOpen(s: Seat, i: number) {
    return s.showCards || s.leakIdx === i || (this.settings.halfMode && this.phase !== 'reveal' && s.revealIdx === i);
  }

  /** Хомура шепчет одну закрытую карту соперника. Может соврать и может сдать всему столу, но кого проверяли, не скажет */
  bribe(playerId: string, targetId: string) {
    this.requireRunning();
    const s = this.seats[this.seatOf(playerId)];
    const target = this.seats[this.seatOf(targetId)];
    if (!s || !BETTING.has(this.phase) || !this.isLive(s)) throw new UserError('Взятку берут, только пока ты в раздаче');
    if (!BRIBE_PERCENT[this.phase]) throw new UserError('До флопа Хомура взяток не берёт');
    if (this.whispers.has(playerId)) throw new UserError('Одна взятка за раздачу, не наглей');
    const hidden = target && target !== s && this.isLive(target) ? target.hole.filter((_, i) => !this.isOpen(target, i)) : [];
    if (!target || !hidden.length) throw new UserError('Про этого игрока шептать нечего');
    const cost = this.bribeCost(s);
    const deal = DEALS[this.moodFor(s)];
    if (s.stack <= cost) throw new UserError(`Хомура берёт ${cost}, и хотя бы 1 фишка должна остаться`);

    let card = hidden[Math.floor(Math.random() * hidden.length)];
    if (Math.random() < deal.lie + (s.debt > 0 ? DEBTOR_LIE : 0)) {
      // враньё не должно быть видно сразу: берём карту, которой он сейчас не видит ни у себя, ни на столе, ни у других
      const seen = new Set<Card>([...s.hole, ...target.hole, ...this.board]);
      for (const o of this.seats) if (o?.inHand) o.hole.forEach((c, i) => { if (this.isOpen(o, i)) seen.add(c); });
      card = newDeck().find((c) => !seen.has(c))!;
    }
    s.stack -= cost;
    this.whispers.set(playerId, { playerId: targetId, card });
    const t = this.tally(s);
    t.bribes++;
    t.bribed += cost;
    const mine = [0, 1].filter((i) => !this.isOpen(s, i));
    if (mine.length && Math.random() < deal.caught) {
      s.leakIdx = mine[Math.floor(Math.random() * mine.length)];
      this.dealer('bribeCaught', { name: s.name, amount: cost, card: cardName(s.hole[s.leakIdx]) }, s);
    }
    this.feel(s, 'bribe');
    this.changed();
  }

  // ───────────────────────── симпатия Хомуры ─────────────────────────

  private heart(s: Seat): Heart {
    let h = this.hearts.get(s.playerId);
    if (!h) this.hearts.set(s.playerId, (h = { score: 0, mood: 0, hand: 0, got: {}, stingy: 0 }));
    return h;
  }

  private moodFor(s: Seat): Mood {
    return this.hearts.get(s.playerId)?.mood ?? 0;
  }

  /** Отношение сдвинулось; за раздачу по одной причине не больше, чем в FEELINGS */
  private feel(s: Seat, why: Feeling, points = Math.abs(FEELINGS[why])) {
    if (s.isBot) return;
    const h = this.heart(s);
    if (h.hand !== this.handNo) { h.hand = this.handNo; h.got = {}; }
    const got = h.got[why] ?? 0;
    const add = Math.min(points, Math.abs(FEELINGS[why]) - got);
    h.got[why] = got + add;
    if (why === 'gift' || why === 'track' || why === 'bribe') h.stingy = 0;
    h.score = Math.max(-MOOD_LIMIT, Math.min(MOOD_LIMIT, h.score + Math.sign(FEELINGS[why]) * add));
    const was = h.mood;
    h.mood = moodOf(h.score, was);
    if (h.mood !== was) this.pushLog({ kind: 'dealer', author: DEALER_NAME, face: h.mood > was ? 'blush' : 'sideEye', text: moodLine(was, h.mood, s.name, why === 'greed') });
  }

  // ───────────────────────── итоги вечера ─────────────────────────

  private tally(s: Seat): Tally {
    let t = this.tallies.get(s.playerId);
    if (!t) this.tallies.set(s.playerId, (t = { name: s.name, character: s.character, hands: 0, net: 0, bluffs: 0, bestBluff: 0, borrowed: 0, gifted: 0, bribes: 0, bribed: 0 }));
    t.name = s.name;
    t.character = s.character;
    return t;
  }

  /** Хост на паузе показывает итоги всему столу */
  showResults(byId: string) {
    this.requireHost(byId);
    if (!this.paused) throw new UserError('Сначала поставь игру на паузу');
    const all = [...this.tallies].map(([playerId, t]) => ({ playerId, ...t }));
    const debtOf = (id: string) => this.seats[this.seatOf(id)]?.debt ?? this.ledger.get(id)?.debt ?? 0;
    const best = (kind: Award['kind'], value: (t: (typeof all)[number]) => number, extra: (t: (typeof all)[number]) => number): Award[] => {
      const top = all.filter((t) => value(t) > 0).sort((a, b) => value(b) - value(a) || extra(b) - extra(a))[0];
      return top ? [{ kind, playerId: top.playerId, name: top.name, character: top.character, value: value(top), extra: extra(top) }] : [];
    };
    this.results = {
      id: ++this.resultsId,
      awards: [
        ...best('fish', (t) => -t.net, (t) => t.hands),
        ...best('bluff', (t) => t.bluffs, (t) => t.bestBluff),
        ...best('debt', (t) => t.borrowed, (t) => debtOf(t.playerId)),
        ...best('sponsor', (t) => t.gifted, () => 0),
        ...best('bribe', (t) => t.bribed, (t) => t.bribes),
      ],
    };
    this.dealer('results');
    this.changed();
  }

  // ───────────────────────── красное-чёрное ─────────────────────────

  private gambler(playerId: string, stage: GambleView['stage']): { g: NonNullable<Room['gamble']>; s: Seat } {
    this.requireRunning();
    const g = this.gamble;
    const s = this.seats[this.seatOf(playerId)];
    if (!g || !s || g.playerId !== playerId || g.stage !== stage) throw new UserError('Сейчас сыграть нельзя');
    // мог успеть подарить или потратить часть выигрыша
    g.stake = Math.min(g.stake, s.stack);
    if (g.stake < 1) throw new UserError('Ставить уже нечего');
    return { g, s };
  }

  gambleStart(playerId: string) {
    const { g, s } = this.gambler(playerId, 'offer');
    g.stage = 'pick';
    const ms = this.settings.gambleTime * 1000;
    this.nextHandIn(ms); // не выбрал вовремя — остаётся при своих
    this.deadline = Date.now() + ms;
    this.dealer('gamble', { name: s.name, amount: g.stake });
    this.changed();
  }

  gamblePick(playerId: string, pick: unknown, color: unknown) {
    if ((pick !== 0 && pick !== 1) || (color !== 'red' && color !== 'black')) throw new UserError('Выбери карту и цвет');
    const { g, s } = this.gambler(playerId, 'pick');
    g.stage = 'done';
    g.pick = pick;
    g.color = color as JokerColor;
    g.win = (pick === g.red) === (color === 'red');
    s.stack -= g.stake;
    g.paid = g.win ? g.stake * 2 : Math.ceil((g.stake * GAMBLE_BACK) / 100);
    s.stack += g.paid;
    this.tally(s).net += g.paid - g.stake;
    s.won = g.win ? s.won + g.stake : 0;
    this.dealer(g.win ? 'gambleWin' : 'gambleLose', { name: s.name, amount: g.win ? g.paid : g.stake, left: g.paid }, s);
    this.deadline = null;
    this.nextHandIn(5000);
    this.changed();
  }

  /** Отказался или передумал: выигрыш остаётся, играем дальше */
  gambleCancel(playerId: string) {
    this.requireRunning();
    const g = this.gamble;
    if (!g || g.playerId !== playerId || g.stage === 'done') throw new UserError('Отказываться уже не от чего');
    // быстрый отказ не отнимает у стола время рассмотреть карты
    this.endGamble(Math.max(800, g.stage === 'offer' ? this.lookUntil - Date.now() : 0));
    this.changed();
  }

  private endGamble(ms: number) {
    this.gamble = null;
    this.deadline = null;
    this.nextHandIn(ms);
  }

  // ───────────────────────── прочие действия ─────────────────────────

  rebuy(playerId: string) {
    const s = this.seats[this.seatOf(playerId)];
    if (!s) throw new UserError('Ты не за столом');
    if (s.stack > 0) throw new UserError('Кредит дают только банкротам~');
    if (s.inHand && this.phase !== 'showdown' && this.phase !== 'waiting') throw new UserError('Дождись конца раздачи');
    s.stack += this.settings.startingStack;
    s.debt += this.settings.startingStack;
    this.tally(s).borrowed += this.settings.startingStack;
    this.dealer('rebuy', { name: s.name, amount: s.debt }, s);
    this.feel(s, 'credit');
    this.changed();
    this.maybeStart();
  }

  repay(playerId: string, rawAmount: unknown) {
    const s = this.seats[this.seatOf(playerId)];
    if (!s) throw new UserError('Ты не за столом');
    if (s.debt <= 0) throw new UserError('Долга нет, ты чист(а)');
    const amount = Math.min(Math.floor(Number(rawAmount)), s.debt);
    if (!Number.isFinite(amount) || amount < 1) throw new UserError('Сколько возвращаем?');
    if (amount > s.stack) throw new UserError('Столько фишек у тебя нет');
    if (amount === s.stack && this.isLive(s)) throw new UserError('Ты ещё в раздаче, оставь себе хотя бы 1 фишку');
    this.payDebt(s, amount, 'repay');
    this.feel(s, 'repay', Math.ceil((amount / this.settings.startingStack) * 20));
    this.changed();
  }

  private payDebt(s: Seat, wanted: number, ev: 'repay' | 'autopay') {
    const amount = Math.min(wanted, s.debt, s.stack);
    if (amount <= 0) return;
    s.stack -= amount;
    s.debt -= amount;
    if (s.debt === 0) this.dealer('repaid', { name: s.name });
    else this.dealer(ev, { name: s.name, amount, left: s.debt });
  }

  // ───────────────────────── подарки и музыка ─────────────────────────

  /** Ещё борется за банк */
  private isLive(s: Seat) {
    return s.inHand && !s.folded && (this.phase === 'reveal' || BETTING.has(this.phase));
  }

  /** Подарок приходит сразу, хоть посреди раздачи: им можно доставить. Уже стоящему олл-ин он пойдёт в следующую раздачу */
  gift(playerId: string, toId: string, rawAmount: unknown) {
    const from = this.seats[this.seatOf(playerId)];
    const to = this.seats[this.seatOf(toId)];
    if (!from || !to || from.leaving || to.leaving) throw new UserError('Игрока уже нет за столом');
    if (from === to) throw new UserError('Себе дарить нельзя');
    const amount = Math.floor(Number(rawAmount));
    if (!Number.isFinite(amount) || amount < 1) throw new UserError('Сколько дарим?');
    if (amount > from.stack) throw new UserError('Столько фишек у тебя нет');
    // остаться в раздаче с нулём без олл-ина нельзя: ход бы завис
    if (amount === from.stack && this.isLive(from)) throw new UserError('Ты ещё в раздаче, оставь себе хотя бы 1 фишку');
    from.stack -= amount;
    to.stack += amount;
    this.tally(from).gifted += amount;
    this.dealer('gift', { name: from.name, to: to.name, amount }, from);
    this.feel(from, 'gift', Math.ceil((amount / this.settings.startingStack) * 40));
    this.changed();
    this.maybeStart();
  }

  /** Хватает ли на трек. Зовём и до похода на ютуб, чтобы не ходить туда зря */
  requireTrackMoney(playerId: string): Seat {
    const s = this.seats[this.seatOf(playerId)];
    if (!s || s.leaving) throw new UserError('Ты не за столом');
    if (this.queue.length >= TRACK_QUEUE) throw new UserError('Очередь забита, подожди');
    // в раздаче нельзя остаться совсем без фишек: это был бы олл-ин без ставки
    if (s.stack < TRACK_COST + (this.isLive(s) ? 1 : 0)) throw new UserError(`Трек стоит ${TRACK_COST}, фишек не хватает`);
    return s;
  }

  playTrack(playerId: string, videoId: string, title: string) {
    const s = this.requireTrackMoney(playerId);
    s.stack -= TRACK_COST;
    this.queue.push({ id: ++this.trackId, videoId, title, by: s.name, byId: playerId, startedAt: 0, endsAt: 0 });
    this.dealer('track', { name: s.name, title });
    this.feel(s, 'track');
    if (!this.track) this.nextTrack();
    this.changed();
  }

  private nextTrack() {
    this.track = this.queue.shift() ?? null;
    if (this.track) {
      this.track.startedAt = Date.now();
      this.track.endsAt = this.track.startedAt + TRACK_MAX_SEC * 1000;
    }
    this.scheduleTrackEnd();
  }

  private scheduleTrackEnd() {
    if (this.musicTimer) clearTimeout(this.musicTimer);
    this.musicTimer = this.track && setTimeout(() => { this.nextTrack(); this.changed(); }, Math.max(0, this.track.endsAt - Date.now()));
  }

  /** Плеер игрока сообщает длину: короткий трек кончится раньше трёх минут */
  trackInfo(playerId: string, id: number, seconds: number) {
    const t = this.track;
    if (!t || t.id !== id || t.measured || this.seatOf(playerId) < 0 || !(seconds >= 1)) return;
    t.measured = true;
    // запас в пару секунд на загрузку, но не дольше трёх минут
    t.endsAt = t.startedAt + Math.min(TRACK_MAX_SEC, seconds + 2) * 1000;
    this.scheduleTrackEnd();
    this.changed();
  }

  /** Трек не включается. Верим только тому, кто платил: у остальных может барахлить своё */
  trackFailed(playerId: string, id: number) {
    const t = this.track;
    if (!t || t.id !== id || t.byId !== playerId) return;
    const s = this.seats[this.seatOf(playerId)];
    const refund = !!s && t.refund !== false;
    if (refund) s.stack += TRACK_COST;
    this.system(`«${t.title}» не включается${refund ? `, ${t.by} получает фишки обратно` : ''}`);
    this.nextTrack();
    this.changed();
  }

  skipTrack(playerId: string, id: number) {
    const t = this.track;
    if (!t || t.id !== id) return;
    if (playerId !== this.hostId) throw new UserError('Выключить трек может только хост');
    this.nextTrack();
    this.changed();
  }

  showCards(playerId: string) {
    const s = this.seats[this.seatOf(playerId)];
    if (!s?.inHand || s.hole.length !== 2 || s.showCards) throw new UserError('Нечего показывать');
    if (!s.folded && this.phase !== 'showdown') throw new UserError('Показать можно после фолда или в конце раздачи');
    s.showCards = true;
    if (s.folded) this.dealer('showFolded', { name: s.name });
    this.feel(s, 'show');
    this.changed();
  }

  chat(playerId: string, text: string) {
    const s = this.seats[this.seatOf(playerId)];
    const t = String(text ?? '').trim().slice(0, 200);
    if (!s || !t) return;
    this.pushLog({ kind: 'chat', author: s.name, text: t });
  }

  // ───────────────────────── боты ─────────────────────────

  private botRevealChoice(s: Seat): number {
    // бот показывает более слабую карту — хитрый
    return rankOf(s.hole[0]) <= rankOf(s.hole[1]) ? 0 : 1;
  }

  private botAct(hand: number, i: number) {
    if (this.handNo !== hand || this.toAct !== i) return;
    const s = this.seats[i]!;
    const pot = this.seats.reduce((sum, x) => sum + (x?.totalBet ?? 0), 0);
    const toCall = this.currentBet - s.bet;
    const str = Math.min(1, Math.max(0, roughStrength(s.hole, this.board) + (Math.random() - 0.5) * 0.3));
    const r = Math.random();
    const raiseTo = () => this.currentBet + Math.max(this.minRaise, Math.floor(pot * (0.5 + Math.random() * 0.5)));
    let msg: ActionMsg;
    if (toCall === 0) {
      if (str > 0.7 && r < 0.7) msg = { type: 'raise', amount: raiseTo() };
      else if (r < 0.12) msg = { type: 'raise', amount: raiseTo() }; // блеф
      else msg = { type: 'check' };
    } else {
      const odds = toCall / (pot + toCall);
      if (str > 0.85 && r < 0.4) msg = { type: 'raise', amount: raiseTo() };
      else if (str > odds + 0.15 || r < 0.08) msg = { type: 'call' };
      else msg = { type: 'fold' };
    }
    try {
      this.applyAction(i, msg);
    } catch {
      this.applyAction(i, { type: toCall > 0 ? 'call' : 'check' });
    }
  }

  // ───────────────────────── утилиты ─────────────────────────

  private nextIdx(from: number, pred: (s: Seat) => boolean): number {
    for (let k = 1; k <= MAX_SEATS; k++) {
      const i = (((from + k) % MAX_SEATS) + MAX_SEATS) % MAX_SEATS;
      const s = this.seats[i];
      if (s && pred(s)) return i;
    }
    return -1;
  }

  /** Шаг раздачи через ms. На паузе он только запоминается и пойдёт, когда её снимут */
  private later(ms: number, run: () => void): Step {
    const t: Step = { run, due: 0, left: ms, handle: null };
    if (!this.paused) this.arm(t);
    return t;
  }

  private arm(t: Step) {
    t.due = Date.now() + t.left;
    t.handle = setTimeout(t.run, t.left);
  }

  private clearTimers() {
    if (this.timer?.handle) clearTimeout(this.timer.handle);
    if (this.botTimer?.handle) clearTimeout(this.botTimer.handle);
    this.timer = null;
    this.botTimer = null;
  }

  dispose() {
    this.clearTimers();
    if (this.musicTimer) clearTimeout(this.musicTimer);
    this.musicTimer = null;
  }

  private changed() {
    this.lastActivity = Date.now();
    this.hooks.onChange();
  }

  private pushLog(e: Omit<LogEntry, 'id' | 'ts'>) {
    const entry: LogEntry = { ...e, id: ++this.logId, ts: Date.now() };
    this.log.push(entry);
    if (this.log.length > 150) this.log.shift();
    this.hooks.onLog(entry);
  }

  /** about — о ком речь: любимчикам и тем, кто бесит, говорит по-разному */
  private dealer(ev: DealerEvent, vars?: Record<string, string | number>, about?: Seat) {
    const mood = about && this.moodFor(about);
    this.pushLog({ kind: 'dealer', author: DEALER_NAME, face: dealerFace(ev, mood), text: dealerLine(ev, vars, mood) });
  }

  private system(text: string) {
    this.pushLog({ kind: 'system', text });
  }

  // ───────────────────────── вид для клиента ─────────────────────────

  viewFor(playerId: string): TableView {
    const myIdx = this.seatOf(playerId);
    const hideReveal = this.phase === 'reveal';
    const seats: (SeatView | null)[] = this.seats.map((s, i) => {
      if (!s) return null;
      const mine = i === myIdx;
      let cards: (Card | null)[] = [];
      if (s.inHand && s.hole.length) {
        cards = s.hole.map((c, k) => (mine || this.isOpen(s, k) ? c : null));
      }
      let handName: string | null = null;
      const shown = s.showCards ? this.hands.get(i) : undefined;
      if (shown) handName = shown.name;
      else if (mine && s.inHand && !s.folded && this.board.length >= 3) handName = bestHand([...s.hole, ...this.board]).name;
      return {
        idx: i, playerId: s.playerId, name: s.name, character: s.character, isBot: s.isBot,
        connected: s.connected, stack: s.stack, bet: s.bet, inHand: s.inHand, folded: s.folded,
        allIn: s.allIn, lastAction: s.lastAction, cards,
        revealIdx: mine || !hideReveal ? s.revealIdx : null,
        leakIdx: s.leakIdx,
        handRank: shown ? this.handRank(i) : null,
        comboCards: shown ? comboCards(shown) : [],
        showCards: s.showCards, lossStreak: s.lossStreak, debt: s.debt,
        won: s.won, handName, leaving: s.leaving, camOn: s.camOn,
      };
    });

    const me = myIdx >= 0 ? this.seats[myIdx]! : null;
    const toCall = me ? Math.min(Math.max(0, this.currentBet - me.bet), me.stack) : 0;
    return {
      code: this.code,
      hostId: this.hostId,
      meId: playerId,
      settings: this.settings,
      started: this.started,
      paused: this.paused,
      phase: this.phase,
      handNo: this.handNo,
      button: this.button,
      board: this.board,
      pot: this.pot(),
      currentBet: this.currentBet,
      toAct: this.toAct,
      deadline: this.paused ? null : this.deadline,
      serverNow: Date.now(),
      isBombPot: this.isBombPot,
      results: this.results,
      bigWin: this.bigWin,
      gamble: this.gamble && { ...this.gamble, red: this.gamble.stage === 'done' ? this.gamble.red : null },
      seats,
      track: this.track,
      queue: this.queue,
      me: me && {
        seatIdx: myIdx,
        toCall,
        canCheck: toCall === 0,
        minRaiseTo: Math.min(this.currentBet + this.minRaise, me.bet + me.stack),
        maxRaiseTo: me.bet + me.stack,
        canRaise: this.mayRaise(me),
        canRebuy: me.stack === 0 && (!me.inHand || this.phase === 'showdown' || this.phase === 'waiting'),
        canShow: me.inHand && me.hole.length === 2 && !me.showCards && (me.folded || this.phase === 'showdown'),
        autoCall: me.autoCall,
        needReveal: this.phase === 'reveal' && me.inHand && !me.folded && me.revealIdx === null,
        hole: me.hole,
        canBribe: !!BRIBE_PERCENT[this.phase] && this.isLive(me) && !this.whispers.has(playerId),
        bribeCost: this.bribeCost(me),
        mood: this.moodFor(me),
        whisper: this.whispers.get(playerId) ?? null,
      },
    };
  }
}
