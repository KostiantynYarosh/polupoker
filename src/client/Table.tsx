import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowUp, Check, Link2, LogOut, Maximize2, MessageSquare, Minimize2, Music, Pause, Play, SlidersHorizontal, Video as VideoIcon, VideoOff, X } from 'lucide-react';
import { cardName } from '../shared/cards';
import { DEBT_PERCENT, GAMBLE_BACK, MAX_SEATS, type ActionMsg, type Award, type AwardKind, type Card, type JokerColor, type LogEntry, type Mood, type ResultsView, type SeatView, type Settings, type TableView } from '../shared/types';
import { DEALER_NAME } from '../shared/characters';
import { Avatar, CardView, ConfirmButton, JokerCard, RelayVideo, Video, Wordmark, fmt, useNow } from './components';
import { Combo, loadArt, sceneOf } from './combo';
import { Homura } from './homura';
import { BigWin, prepareWin } from './kush';
import { CutIn, useScene } from './scenes';
import { SnowCap, Snowfall } from './snow';
import { useSpoken } from './spoken';
import { artSpots, layoutTable, useSize, type Big, type Point } from './layout';
import { MusicPanel, MusicPlayer, NowPlaying, useVolume } from './music';
import { act, emit, load, save, toast } from './socket';
import { CORNERS, useStretch, type Corner } from './stretch';
import { mesh, startCamera, stopCamera, useMesh } from './webcam';

const BETTING = new Set(['preflop', 'flop', 'turn', 'river']);

function secs(deadline: number | null, now: number): number | null {
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

export function Table({ view, log, clockOffset }: { view: TableView; log: LogEntry[]; clockOffset: number }) {
  const me = view.me;
  const myIdx = me?.seatIdx ?? 0;
  const isHost = view.hostId === view.meId;
  const now = useNow() + clockOffset;
  const [showSettings, setShowSettings] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false); // телефон: шторка снизу
  const [chatHidden, setChatHidden] = useState(() => load('pp-chat') === 'hidden'); // комп: колонка справа
  const lastChat = [...log].reverse().find((e) => e.kind === 'chat')?.id ?? 0;
  const [seenChat, setSeenChat] = useState(lastChat);
  useEffect(() => { if (!chatHidden) setSeenChat(lastChat); }, [chatHidden, lastChat]);
  const unread = chatHidden && lastChat > seenChat;
  const toggleChat = () => { save('pp-chat', chatHidden ? '' : 'hidden'); setChatHidden(!chatHidden); };
  const [musicOpen, setMusicOpen] = useState(false);
  const [volume, setVolume] = useVolume();
  const stageRef = useRef<HTMLDivElement>(null);
  const size = useSize(stageRef);
  const meshState = useMesh();

  // ── вебки: держим соединения со всеми живыми людьми за столом ──
  const humanKey = view.seats
    .filter((s): s is SeatView => !!s && !s.isBot && s.connected && s.playerId !== view.meId)
    .map((s) => `${s.playerId}:${s.camOn ? 1 : 0}`).sort().join(',');
  useEffect(() => { mesh.sync(view.meId, humanKey ? humanKey.split(',').map((x) => ({ id: x.slice(0, -2), cam: x.endsWith('1') })) : []); }, [view.meId, humanKey]);
  useEffect(() => () => { mesh.sync('', []); }, []);
  const mySeat = me ? view.seats[me.seatIdx] : null;
  const myCamOn = mySeat?.camOn;
  useEffect(() => {
    // после переподключения сервер считает камеру выключенной — напомним
    if (mesh.local && myCamOn === false) emit('cam', { on: true });
  }, [myCamOn]);

  const toggleCam = async () => {
    if (mesh.local) {
      await stopCamera();
      emit('cam', { on: false });
      return;
    }
    try {
      await mesh.setLocal(await startCamera());
      emit('cam', { on: true });
    } catch {
      toast('Камера не включилась. Проверь разрешение в браузере и что открыта https-ссылка');
    }
  };

  // ── ход заранее: фолд, чек или колл, пока думают другие ──
  const myTurn = me !== null && view.toAct === me.seatIdx && BETTING.has(view.phase) && !view.paused;
  const [pre, setPre] = useState<{ hand: number; type: PreAction; toCall: number } | null>(null);
  // чек и колл действуют, только пока ставка та же, что при нажатии; новая раздача сбрасывает всё
  const preNow = pre && pre.hand === view.handNo && (pre.type === 'fold' || me?.toCall === pre.toCall) ? pre.type : null;
  useEffect(() => { if (pre && !preNow) setPre(null); }, [pre, preNow]);
  useEffect(() => {
    if (!myTurn) return;
    if (!preNow) { beep(); return; }
    const t = setTimeout(async () => {
      await act('action', { type: preNow });
      setPre((cur) => (cur === pre ? null : cur));
    }, 300);
    return () => clearTimeout(t);
  }, [myTurn, view.handNo, view.phase, preNow]);

  // ── красное-чёрное: какую из двух карт взял, видно только мне, пока не назван цвет ──
  const [joker, setJoker] = useState<number | null>(null);

  // картинки к комбинациям догружаем, когда стол уже открылся
  useEffect(() => { const t = setTimeout(loadArt, 2500); return () => clearTimeout(t); }, []);

  const picking = view.gamble?.stage === 'pick' && view.gamble.playerId === view.meId;
  useEffect(() => { if (!picking) setJoker(null); }, [picking]);

  // ── взятка: что нашептала Хомура, вижу только я ──
  const whisper = me?.whisper ?? null;
  const whisperKey = whisper ? `${view.handNo}:${whisper.playerId}:${whisper.card}` : '';
  useEffect(() => {
    const about = whisper && view.seats.find((s) => s?.playerId === whisper.playerId);
    const leak = view.seats.find((s) => s?.playerId === view.meId)?.leakIdx ?? null;
    if (about) toast(`Хомура шепчет: у игрока ${about.name} ${cardName(whisper.card)}${leak === null ? '' : `. Но и тебя сдала, все видят: ${cardName(me!.hole[leak])}`}`);
  }, [whisperKey]);

  // ── врезки и реплики ──
  const { scene, next, leaving } = useScene(view);
  // первый куш не должен дёргаться: готовим видеокарту заранее, когда на столе нет сцен
  useEffect(() => { if (next) return; const t = setTimeout(prepareWin, 5000); return () => clearTimeout(t); }, [!next]);
  const spoken = useSpoken(log, clockOffset);

  // ── итоги вечера: открываются у всех сразу, закрывает каждый сам ──
  const [closedResults, setClosedResults] = useState(0);

  // ── раскладка: игроки равномерно по кругу, я всегда внизу ──
  const order = view.seats
    .map((s, i) => ({ s, k: (i - myIdx + MAX_SEATS) % MAX_SEATS }))
    .filter((x): x is { s: SeatView; k: number } => !!x.s)
    .sort((a, b) => a.k - b.k)
    .map((x) => x.s);
  const canRepay = !!mySeat && mySeat.debt > 0 && mySeat.stack > 0;
  const stretch = useStretch(order.map((s) => s.playerId), size, canRepay);
  const waiting = view.phase === 'waiting';
  const wantKey = JSON.stringify(stretch.wants);
  const plan = useMemo(() => layoutTable(order.length, size.w, size.h, waiting, stretch.wants, canRepay), [order.length, size.w, size.h, waiting, wantKey, canRepay]);
  const art = useMemo(() => artSpots(order.length, size.w, size.h), [order.length, size.w, size.h]);
  const face = parseFloat(plan.vars['--face']);
  // чью камеру растянули или кто сорвал куш, у того просим картинку чётче
  const largeKey = order.filter((s, k) => !s.isBot && s.playerId !== view.meId && ((plan.bigs[k]?.h ?? 0) > 130 || s.playerId === view.bigWin?.playerId)).map((s) => s.playerId).join();
  useEffect(() => { mesh.setLarge(largeKey ? largeKey.split(',') : []); }, [largeKey]);

  useEffect(() => {
    if (!menuFor && !musicOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenuFor(null); setMusicOpen(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuFor, musicOpen]);

  const copyInvite = async () => {
    const link = `${location.origin}/?room=${view.code}`;
    try { await navigator.clipboard.writeText(link); toast('Ссылка скопирована, кидай друзьям'); }
    catch { toast(link); }
  };

  const leave = async () => {
    await stopCamera();
    await emit('leaveRoom');
    history.replaceState(null, '', '/');
  };

  const camOf = (s: SeatView, isMe: boolean): ReactNode => {
    if (!s.camOn) return null;
    if (isMe) return mesh.local && <Video stream={mesh.local} mirror />;
    const direct = meshState.direct(s.playerId);
    if (direct) return <Video stream={direct} />;
    return meshState.relayed(s.playerId) ? <RelayVideo id={s.playerId} /> : null;
  };

  // во врезке: живая камера, а если её нет — картинка крупно. Место берём свежее: камеру могли только что включить
  const sceneFace = (s: SeatView) => camOf(order.find((x) => x.playerId === s.playerId) ?? s, s.playerId === view.meId) || <Avatar character={s.character} tight />;

  // куш: если победитель уже пошёл в красное-чёрное, освобождаем стол
  const win = next?.kind === 'win' && (!view.gamble || view.gamble.stage === 'offer') ? next : null;

  // «Погасить долг» держим подальше от кнопок хода, чтобы не нажать вторым кликом. Только открывает, поэтому двойной клик безвреден
  const openRepay = (e: MouseEvent) => { e.stopPropagation(); setMusicOpen(false); setMenuFor(view.meId); };

  const menuIdx = order.findIndex((s) => s.playerId === menuFor);
  const menuSeat = order[menuIdx];
  const menuPoint = plan.seats[menuIdx]?.seat;

  return (
    <div className={`room ${chatHidden ? 'no-chat' : ''} ${win && scene ? 'is-quaking' : ''} ${scene?.kind === 'combo' || (win && scene) ? 'is-scene' : ''} ${view.gamble?.playerId === view.meId ? 'is-choosing' : ''}`}>
      <header className={`topbar ${view.track ? 'has-music' : ''}`}>
        <Wordmark />
        <button className="btn btn-quiet room-code" onClick={copyInvite} aria-label={`Стол ${view.code}, скопировать ссылку-приглашение`}>
          <span className="label-lg">Стол</span> <b>{view.code}</b> <Link2 />
        </button>
        <span className="topbar-info"><span className="label-lg">Блайнды </span>{fmt(view.settings.smallBlind)}/{fmt(view.settings.bigBlind)}</span>
        {view.handNo > 0 && <span className="topbar-info label-lg">Раздача {view.handNo}</span>}
        <MusicPlayer track={view.track} clockOffset={clockOffset} volume={volume} />
        {view.track && <NowPlaying track={view.track} now={now} />}
        <span className="spacer" />
        <button className="btn btn-quiet" aria-expanded={musicOpen} aria-label="Музыка" onClick={() => { setMenuFor(null); setMusicOpen(!musicOpen); }}>
          <Music /><span className="label-lg">Музыка</span>
        </button>
        <button className="btn btn-quiet" aria-pressed={!!mesh.local} aria-label={mesh.local ? 'Выключить камеру' : 'Включить камеру'} onClick={toggleCam}>
          {mesh.local ? <VideoIcon /> : <VideoOff />}<span className="label-lg">{mesh.local ? 'Камера включена' : 'Камера'}</span>
        </button>
        {isHost && view.started && (
          <button className="btn btn-quiet pause-btn" aria-pressed={view.paused} aria-label={view.paused ? 'Продолжить игру' : 'Остановить игру'} onClick={() => act(view.paused ? 'resume' : 'pause')}>
            {view.paused ? <Play /> : <Pause />}<span className="label-lg">{view.paused ? 'Продолжить' : 'Пауза'}</span>
          </button>
        )}
        {isHost && <button className="btn btn-quiet btn-icon" aria-label="Настройки стола" onClick={() => setShowSettings(true)}><SlidersHorizontal /></button>}
        <button className="btn btn-quiet chat-btn" aria-pressed={!chatHidden} aria-label={chatHidden ? `Показать чат${unread ? ', есть новые сообщения' : ''}` : 'Спрятать чат'} onClick={toggleChat}>
          <MessageSquare />Чат{unread && <i className="chat-dot" />}
        </button>
        <ConfirmButton className="btn btn-quiet" onConfirm={leave} ask="Точно?"><LogOut /><span className="label-lg">Выйти</span></ConfirmButton>
        {musicOpen && <MusicPanel view={view} now={now} volume={volume} setVolume={setVolume} onClose={() => setMusicOpen(false)} />}
      </header>

      <Snowfall />
      <main className="stage" ref={stageRef} style={plan.vars as CSSProperties} data-tall={plan.tall} data-stretching={stretch.dragging?.cursor} onClick={() => { setMenuFor(null); setMusicOpen(false); }}>
        {(['left', 'right'] as const).map((side) => <div key={side} className={`table-art is-${side}`} style={art[side]} aria-hidden="true" />)}
        <div className="felt" />

        <Center view={view} say={spoken} now={now} tall={plan.tall} style={{ left: plan.center.x, top: plan.center.y }} onInvite={copyInvite} joker={joker} onJoker={picking && !view.paused ? setJoker : undefined} />

        {size.w > 0 && order.map((s, k) => {
          const p = plan.seats[k];
          const isMe = s.playerId === view.meId;
          const big = plan.bigs[k] ?? null;
          return (
            <Seat
                key={s.playerId} seat={s} at={p.seat} isMe={isMe} phase={view.phase}
                active={view.toAct === s.idx} button={view.button === s.idx && view.handNo > 0}
                isHost={s.playerId === view.hostId}
                timeLeft={view.toAct === s.idx && view.deadline ? Math.max(0, (view.deadline - now) / (view.settings.turnTime * 1000)) : null}
                urgent={view.toAct === s.idx && (secs(view.deadline, now) ?? 99) <= 5}
                big={big} held={stretch.dragging?.id === s.playerId && (stretch.dragging.glide ? 'glide' : 'held')} onGrab={plan.tall ? undefined : (e, corner) => stretch.grab(e, s.playerId, plan.fitted, corner)}
                onStretch={() => stretch.resize(s.playerId, big ? 1 : 2, plan.fitted)}
                cam={camOf(s, isMe)} whisper={whisper?.playerId === s.playerId ? whisper.card : undefined} z={p.z} half={view.settings.halfMode} onRepay={isMe && canRepay && plan.tall ? openRepay : undefined}
                onMenu={isMe && !s.debt ? undefined : () => { setMusicOpen(false); setMenuFor(menuFor === s.playerId ? null : s.playerId); }}
              />
          );
        })}

        {canRepay && !plan.tall && <button className="btn btn-repay" onClick={openRepay}>Погасить долг <b>{fmt(mySeat.debt)}</b></button>}

        {menuSeat && menuPoint && (menuSeat.playerId !== view.meId || menuSeat.debt > 0) && (
          <SeatMenu key={menuSeat.playerId} seat={menuSeat} at={menuPoint} face={plan.bigs[menuIdx]?.h ?? face} stageH={size.h} stack={mySeat?.stack ?? 0} isMe={menuSeat.playerId === view.meId} canKick={isHost && menuSeat.playerId !== view.meId}
            bribe={me?.canBribe && !view.paused && menuSeat.inHand && !menuSeat.folded && menuSeat.cards.includes(null) ? me.bribeCost : null} early={view.phase === 'preflop' && !!mySeat?.inHand && !mySeat.folded && menuSeat !== mySeat && menuSeat.inHand && !menuSeat.folded} whisper={whisper?.playerId === menuSeat.playerId ? whisper.card : null} mood={me?.mood ?? 0} onClose={() => setMenuFor(null)} />
        )}
      </main>

      <footer className="controls"><Controls view={view} now={now} isHost={isHost} pre={preNow} setPre={(type) => setPre(type && { hand: view.handNo, type, toCall: me?.toCall ?? 0 })} joker={joker} onResults={() => setClosedResults(0)} /></footer>

      <Chat log={log} clockOffset={clockOffset} mood={me ? me.mood : null} open={chatOpen} setOpen={setChatOpen}
        dealer={<Homura mood={me ? me.mood : null} spoken={spoken} clockOffset={clockOffset} busy={!!scene} bored={view.paused || waiting} />} />

      {scene?.kind === 'allin' && <CutIn key={scene.id} name={scene.seat.name} leaving={leaving} face={sceneFace(scene.seat)} />}
      {next?.kind === 'combo' && <Combo key={next.id} rank={next.rank} scene={sceneOf(next.rank, next.handNo)} kicker={next.kicker} cards={next.cards} names={next.names} waiting={!scene} leaving={leaving} face={sceneFace(next.seat)} />}

      {win && <BigWin key={win.id} name={win.seat.name} amount={win.seat.won} quick={win.quick} waiting={!scene} leaving={leaving} face={sceneFace(win.seat)} />}

      {view.results && view.results.id !== closedResults && (
        <ResultsDialog key={view.results.id} results={view.results} onClose={() => setClosedResults(view.results!.id)}
          face={(a) => { const s = order.find((x) => x.playerId === a.playerId); const live = s?.camOn && (s.playerId === view.meId ? mesh.local : meshState.direct(s.playerId)); return live ? <Video stream={live} mirror={s.playerId === view.meId} /> : <Avatar character={a.character} tight />; }} />
      )}
      {showSettings && <SettingsDialog settings={view.settings} onClose={() => setShowSettings(false)} />}
    </div>
  );
}

// ───────────────────────── центр стола ─────────────────────────

function Center({ view, say, now, tall, style, onInvite, joker, onJoker }: { view: TableView; say: ReturnType<typeof useSpoken>; now: number; tall: boolean; style: CSSProperties; onInvite: () => void; joker: number | null; onJoker?: (i: number) => void }) {
  const me = view.me;

  if (view.phase === 'waiting') {
    return (
      <div className="center" style={style}>
        <div className="invite">
          <p>{view.started ? 'Ждём второго игрока с фишками' : 'Зови друзей, код стола'}</p>
          <strong className="invite-code">{view.code}</strong>
          <button className="btn" onClick={onInvite}><Link2 />Скопировать ссылку</button>
        </div>
      </div>
    );
  }

  if (me?.needReveal && !view.paused) {
    return (
      <div className="center is-picking" style={style}>
        <div className="pick">
          <p className="pick-title">Какую карту показать столу?</p>
          <div className="pick-cards">
            {me.hole.map((c, i) => (
              <button key={i} className="pick-card" onClick={() => act('reveal', { index: i })}><CardView card={c} open={false} dark size="pick" /></button>
            ))}
          </div>
          <p className="pick-hint">Её увидят все. Осталось <b>{secs(view.deadline, now)} с</b></p>
        </div>
      </div>
    );
  }

  const g = view.gamble;
  if (g && g.stage !== 'offer') {
    const picked = g.pick ?? joker;
    const who = view.seats.find((s) => s?.playerId === g.playerId)?.name ?? '';
    const color = (i: number): JokerColor | null => (g.red === null ? null : g.red === i ? 'red' : 'black');
    return (
      <div className="center" style={style}>
        <div className={`board jokers ${tall ? '' : 'is-large'}`}>
          {[0, 1].map((i) => onJoker
            ? <button key={i} className="joker-pick" aria-pressed={picked === i} aria-label={i === 0 ? 'Левая карта' : 'Правая карта'} onClick={() => onJoker(i)}><JokerCard color={null} picked={picked === i} close={tall} /></button>
            : <JokerCard key={i} color={color(i)} picked={picked === i} close={tall} />)}
        </div>
        <p className="pot"><span>{g.stage === 'done' ? (g.win ? 'Угадано, забирает' : 'Мимо, вернулось') : view.paused ? 'Пауза, на кону' : g.playerId === view.meId ? 'На кону' : `Рискует ${who}`}</span> <b>{fmt(g.stage === 'pick' ? g.stake : g.paid)}</b></p>
      </div>
    );
  }

  const fresh = say && Date.now() - say.at < 12000;
  return (
    <div className="center" style={style}>
      {!tall && (
        <div className={`say ${fresh || view.paused ? '' : 'is-stale'}`}>
          {view.paused ? <p className="say-pause">Пауза</p> : say && <p key={say.entry.id}><b>{DEALER_NAME}</b> {say.entry.text}</p>}
        </div>
      )}
      {view.phase === 'reveal' ? (
        <p className="center-note">{view.paused ? 'Карту выберешь после паузы' : `Остальные выбирают карту, ${secs(view.deadline, now)} с`}</p>
      ) : (
        <div className="board" aria-label="Общие карты">
          {view.board.map((c, i) => <CardView key={c} card={c} size="board" />)}
          {Array.from({ length: 5 - view.board.length }, (_, i) => <div key={`e${i}`} className="card card-board is-slot" />)}
        </div>
      )}
      <p className="pot"><span>{view.isBombPot ? 'Бомб-пот' : 'Банк'}</span> <b>{fmt(view.pot)}</b></p>
    </div>
  );
}

// ───────────────────────── место игрока ─────────────────────────

function Seat({ seat: s, at, isMe, active, button, isHost, timeLeft, urgent, phase, cam, z, half, big, held, whisper, onMenu, onRepay, onGrab, onStretch }: {
  seat: SeatView; at: Point; isMe: boolean; active: boolean; button: boolean; isHost: boolean;
  timeLeft: number | null; urgent: boolean; phase: string; cam: ReactNode; z: number; half: boolean; onMenu?: () => void; onRepay?: (e: MouseEvent) => void;
  big: Big | null; held: false | 'held' | 'glide'; whisper?: Card; onGrab?: (e: PointerEvent<HTMLElement>, corner?: Corner) => void; onStretch: () => void;
}) {
  const won = s.won > 0 && phase === 'showdown';
  const offline = !s.connected && !s.isBot;
  const cls = ['seat', big && 'is-big', held && 'is-held', held === 'glide' && 'is-gliding', isMe && 'is-me', active && 'is-active', s.folded && 'is-folded', won && 'is-winner', offline && 'is-offline', !s.inHand && phase !== 'waiting' && 'is-out']
    .filter(Boolean).join(' ');
  const tilt = s.lossStreak >= 2;

  const status = offline ? 'нет связи'
    : s.handName ?? s.lastAction ?? (tilt ? `тильт ×${s.lossStreak}` : s.isBot ? 'бот' : isHost ? 'хост' : '');

  const face = cam || <Avatar character={s.character} tight />;

  return (
    <div className={cls} style={{ left: at.x, top: at.y, zIndex: z, ...(big && { width: big.tileW, '--face': `${big.h}px`, '--face-w': `${big.w}px` }) } as CSSProperties}>
      <div className="seat-top">
        <div className="face-wrap" onPointerDown={onGrab && ((e) => onGrab(e))}>
          {onMenu
            ? <button className="face" onClick={(e) => { e.stopPropagation(); onMenu(); }} aria-label={isMe ? 'Погасить долг' : `${s.name}: меню игрока`}>{face}</button>
            : <div className="face">{face}</div>}
          <SnowCap seed={s.playerId} />
          {button && <span className="dealer-chip" title="Дилер раздачи">D</span>}
          {onGrab && CORNERS.map((c) => (
            <i key={c} className={`corner corner-${c}`} onPointerDown={(e) => { e.stopPropagation(); onGrab(e, c); }} onClick={(e) => { if (onMenu) { e.stopPropagation(); onMenu(); } }} />
          ))}
          {onGrab && (
            <button className="stretch" title={big ? 'Вернуть обычный размер' : 'Увеличить'} aria-label={big ? `${s.name}: обычный размер` : `${s.name}: увеличить`} onClick={(e) => { e.stopPropagation(); onStretch(); }}>
              {big ? <Minimize2 /> : <Maximize2 />}
            </button>
          )}
        </div>
        {s.cards.length > 0 && (
          <div className="hole">
            {s.cards.map((c, i) => c === null && whisper && i === s.cards.indexOf(null) && !s.cards.includes(whisper)
              ? <CardView key={i} card={whisper} whisper />
              : <CardView key={i} card={c} open={!isMe || s.showCards || s.revealIdx === i || s.leakIdx === i} dark={half} leaked={isMe && !s.showCards && s.leakIdx === i} />)}
          </div>
        )}
      </div>
      <div className="seat-line">
        <span className="seat-name">{s.name}</span>
        <b className="seat-stack">{s.stack > 0 ? fmt(s.stack) : s.allIn && phase !== 'showdown' ? 'олл-ин' : '0'}</b>
      </div>
      <div className="seat-line seat-sub">
        <span className="seat-status">{status}</span>
        {onRepay ? <button className="seat-debt" onClick={onRepay}>Погасить {fmt(s.debt)}</button> : s.debt > 0 && <span className="seat-debt">долг {fmt(s.debt)}</span>}
      </div>
      {won ? <div className="bet">+{fmt(s.won)}</div> : s.bet > 0 && phase !== 'showdown' && <div className="bet" title="Ставка">{fmt(s.bet)}</div>}
      <div className={`seat-timer ${urgent ? 'is-urgent' : ''}`}>{timeLeft !== null && <i style={{ transform: `scaleX(${timeLeft})` }} />}</div>
    </div>
  );
}

function SeatMenu({ seat, at, face, stageH, stack, isMe, canKick, bribe, early, whisper, mood, onClose }: { seat: SeatView; at: Point; face: number; stageH: number; stack: number; isMe: boolean; canKick: boolean; bribe: number | null; early: boolean; whisper: Card | null; mood: Mood; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  // под верхними местами, над нижними; у растянутого места меню ложится поверх, лишь бы не уйти за край
  const below = at.y < stageH / 2;
  const height = 140 + (isMe ? 44 : 0) + (canKick ? 44 : 0) + (bribe !== null ? 100 : whisper || early ? 32 : 0);
  const top = below ? Math.min(at.y + face / 2 + 40, Math.max(0, stageH - height)) : Math.max(at.y - face / 2 - 34, Math.min(height, stageH));
  const sum = Math.floor(Number(amount));
  // на своём месте возвращаем долг, на чужом — дарим
  const max = isMe ? Math.min(stack, seat.debt) : stack;
  const ok = sum >= 1 && sum <= max;
  const sums: [string, number][] = isMe ? [['500', 500], [fmt(1000), 1000], ['Весь', seat.debt]] : [['100', 100], ['500', 500], [fmt(1000), 1000]];
  const pay = async () => { if (await (isMe ? act('repay', { amount: sum }) : act('gift', { toId: seat.playerId, amount: sum }))) onClose(); };
  return (
    <div className={`seat-menu ${below ? 'is-below' : ''}`} style={{ '--x': `${at.x}px`, top } as CSSProperties} role="dialog" aria-label={isMe ? 'Погасить долг' : `Игрок ${seat.name}`} onClick={(e) => e.stopPropagation()}>
      {isMe ? <p>Твой долг: <b>{fmt(seat.debt)}</b></p> : <p>Подарить фишки: <b>{seat.name}</b></p>}
      <form onSubmit={(e) => { e.preventDefault(); if (ok) pay(); }}>
        <div className="gift-sums">
          {sums.map(([label, v]) => <button key={label} type="button" className="btn btn-sm" aria-pressed={sum === v} disabled={v > max} onClick={() => setAmount(String(v))}>{label}</button>)}
        </div>
        <input className="input" type="number" inputMode="numeric" min={1} max={max} value={amount} placeholder="Сумма" aria-label={isMe ? 'Сколько вернуть' : 'Сколько фишек подарить'} onChange={(e) => setAmount(e.target.value)} />
        <button className="btn btn-white" disabled={!ok}>{isMe ? 'Погасить' : 'Подарить'}</button>
      </form>
      {isMe && <p className="seat-menu-note">И {DEBT_PERCENT}% с каждого выигранного банка уходят сюда сами</p>}
      {bribe !== null && (
        <div className="seat-menu-bribe">
          <button className="btn btn-sm" disabled={stack <= bribe} onClick={async () => { if (await act('bribe', { toId: seat.playerId })) onClose(); }}>Взятка Хомуре <b>{fmt(bribe)}</b></button>
          <p className="seat-menu-note">{stack <= bribe ? 'Не хватает фишек' : MOODS[mood].bribe}</p>
        </div>
      )}
      {early && <p className="seat-menu-note">Взятка Хомуре: только с флопа</p>}
      {whisper && <p>Хомура шепнула: <b>{cardName(whisper)}</b></p>}
      {canKick && <ConfirmButton className="btn btn-quiet btn-sm" ask="Точно выгнать?" onConfirm={() => { act('kick', { playerId: seat.playerId }); onClose(); }}>Выгнать из-за стола</ConfirmButton>}
    </div>
  );
}

// ───────────────────────── действия ─────────────────────────

type PreAction = 'fold' | 'check' | 'call';

function Controls({ view, now, isHost, pre, setPre, joker, onResults }: { view: TableView; now: number; isHost: boolean; pre: PreAction | null; setPre: (type: PreAction | null) => void; joker: number | null; onResults: () => void }) {
  const me = view.me;
  // если ход выбран заранее, кнопки хода не показываем: он сейчас сделается сам
  const myTurn = me !== null && view.toAct === me.seatIdx && BETTING.has(view.phase) && !pre;
  const [raise, setRaise] = useState(0);
  const minRaiseTo = me?.minRaiseTo ?? 0;
  useEffect(() => { setRaise(minRaiseTo); }, [minRaiseTo, myTurn]);
  // кнопки только что появились под пальцем: случайное нажатие не считаем
  const shownAt = useRef(0);
  useEffect(() => { if (myTurn) shownAt.current = Date.now(); }, [myTurn, view.handNo, view.phase]);
  const play = (action: ActionMsg) => { if (Date.now() - shownAt.current > 350) act('action', action); };

  if (!me) return null;

  if (view.paused) {
    const host = view.seats.find((s) => s?.playerId === view.hostId);
    const full = view.seats.every(Boolean);
    return (
      <div className="idle is-paused">
        {(isHost || !host?.connected) && <button className="btn btn-lg btn-white" onClick={() => act('resume')}>Продолжить</button>}
        {isHost && <button className="btn btn-lg" disabled={full} onClick={() => act('addBot')}>{full ? 'Стол полон' : 'Добавить бота'}</button>}
        {isHost ? <button className="btn btn-lg" onClick={() => { onResults(); act('results'); }}>Итоги вечера</button>
          : view.results && <button className="btn btn-lg" onClick={onResults}>Итоги вечера</button>}
        {isHost && <ConfirmButton className="btn btn-lg" ask="Точно? С нуля" onConfirm={() => act('restart')}>Начать заново</ConfirmButton>}
        {me.canRebuy && <button className="btn btn-lg" onClick={() => act('rebuy')}>Взять кредит <b>+{fmt(view.settings.startingStack)}</b></button>}
        {!isHost && <span className="idle-note">{host?.connected ? `Пауза. Ждём, когда ${host.name} продолжит` : 'Пауза. Хост пропал, продолжить может любой'}</span>}
      </div>
    );
  }

  const g = view.gamble;
  if (g?.stage === 'pick' && g.playerId === view.meId) {
    const say = (color: JokerColor) => act('gamblePick', { pick: joker, color });
    return (
      <div className="idle">
        <button className="btn btn-lg btn-red" disabled={joker === null} onClick={() => say('red')}>Красный</button>
        <button className="btn btn-lg" disabled={joker === null} onClick={() => say('black')}>Чёрный</button>
        <button className="btn btn-lg btn-quiet" onClick={() => act('gambleCancel')}>Забрать {fmt(g.stake)}</button>
        <span className="idle-note">{joker === null ? 'Нажми на одну из карт,' : 'Какого цвета джокер?'} {secs(view.deadline, now)} с</span>
      </div>
    );
  }

  // стоит на одном месте и в свой ход, и в чужой: про него вспоминают как раз, когда время уже идёт
  const autoCall = (
    <label className="auto-call" title="Время вышло: уравняет, а не сбросит. Больше половины фишек сам не поставит">
      Авто-колл<input className="switch" type="checkbox" role="switch" checked={me.autoCall} onChange={(e) => act('autoCall', { on: e.target.checked })} />
    </label>
  );

  if (myTurn) {
    const min = me.minRaiseTo;
    const max = me.maxRaiseTo;
    const step = view.settings.smallBlind;
    const clamp = (v: number) => Math.max(min, Math.min(max, Math.floor(v) || min));
    const snap = (v: number) => (v >= max - step / 2 ? max : clamp(Math.round(v / step) * step));
    const potRaise = (frac: number) => clamp(view.currentBet + (view.pot + me.toCall) * frac);
    const to = clamp(raise);
    const allInCall = me.toCall >= (view.seats[me.seatIdx]?.stack ?? 0);
    const left = secs(view.deadline, now) ?? 0;
    const sliderOk = me.canRaise && max > min;
    const presets: [string, number][] = [['Мин', min], ['½ банка', potRaise(0.5)], ['Банк', potRaise(1)], ['Олл-ин', max]];
    return (
      <div className="turn">
        <div className="turn-basic">
          <button className="btn btn-lg" onClick={() => play({ type: 'fold' })}>Фолд</button>
          <button className="btn btn-lg btn-white" onClick={() => play({ type: me.canCheck ? 'check' : 'call' })}>
            {me.canCheck ? 'Чек' : <>{allInCall ? 'Олл-ин' : 'Колл'} <b>{fmt(me.toCall)}</b></>}
          </button>
          <span className={`turn-clock ${left <= 5 ? 'is-urgent' : ''}`} role="timer" aria-label={`Осталось ${left} секунд`}>{left}</span>
        </div>
        {autoCall}
        {me.canRaise && (
          <div className="turn-raise">
            {sliderOk && (
              <>
                <div className="presets">
                  {presets.map(([label, v]) => <button key={label} className="btn btn-quiet btn-sm" aria-pressed={to === v} onClick={() => setRaise(v)}>{label}</button>)}
                </div>
                <input type="range" className="slider" aria-label="Размер рейза" min={min} max={max} step={1} value={to}
                  style={{ '--fill': `${((to - min) / (max - min)) * 100}%` } as CSSProperties} onChange={(e) => setRaise(snap(Number(e.target.value)))} />
                <input type="number" className="input raise-input" aria-label="Сумма рейза" min={min} max={max} value={raise || ''}
                  onChange={(e) => setRaise(Number(e.target.value))} onBlur={() => setRaise(to)} />
              </>
            )}
            <button className="btn btn-lg btn-raise" onClick={() => play(to >= max ? { type: 'allin' } : { type: 'raise', amount: to })}>
              {to >= max ? 'Олл-ин' : view.currentBet === 0 ? 'Бет' : 'Рейз до'} <b>{fmt(to)}</b>
            </button>
          </div>
        )}
      </div>
    );
  }

  const actor = view.toAct !== null ? view.seats[view.toAct] : null;
  const seated = view.seats.filter(Boolean).length;
  const mine = view.seats[me.seatIdx];
  const fighting = (s: SeatView | null) => !!s && s.inHand && !s.folded && !s.allIn;
  const canPlan = BETTING.has(view.phase) && fighting(mine) && view.seats.some((s) => s !== mine && fighting(s));
  if (canPlan) {
    const match = me.toCall > 0 ? 'call' : 'check';
    // те же места и размеры, что у кнопок хода: когда ход дойдёт, ничего не сдвинется
    return (
      <div className="turn is-plan">
        <div className="turn-basic">
          <button className="btn btn-lg" aria-pressed={pre === 'fold'} aria-label="Фолд заранее" onClick={() => setPre(pre === 'fold' ? null : 'fold')}>{pre === 'fold' && <Check />}Фолд</button>
          <button className="btn btn-lg" aria-pressed={pre === match} aria-label={match === 'check' ? 'Чек заранее, если не поднимут' : `Колл ${me.toCall} заранее, если не поднимут`} onClick={() => setPre(pre === match ? null : match)}>
            {pre === match && <Check />}{match === 'check' ? 'Чек' : <>{me.toCall >= (mine?.stack ?? 0) ? 'Олл-ин' : 'Колл'} <b>{fmt(me.toCall)}</b></>}
          </button>
          <span className="turn-clock">{actor && secs(view.deadline, now)}</span>
        </div>
        {autoCall}
        <p className="turn-note">{pre === 'fold' ? 'Сброшу, как только дойдёт ход' : pre === 'check' ? 'Чекну, если не поднимут' : pre === 'call' ? 'Уравняю, если не поднимут' : actor && `Ходит ${actor.name}`}</p>
      </div>
    );
  }
  return (
    <div className="idle">
      {!view.started && isHost && (
        <>
          <button className="btn btn-lg btn-white" disabled={seated < 2} onClick={() => act('start')}>Начать игру</button>
          <button className="btn btn-lg" disabled={seated >= MAX_SEATS} onClick={() => act('addBot')}>Добавить бота</button>
          {seated < 2 && <span className="idle-note">Нужен хотя бы один соперник</span>}
        </>
      )}
      {!view.started && !isHost && <span className="idle-note">Хост вот-вот начнёт игру</span>}
      {view.started && view.phase === 'waiting' && isHost && !me.canRebuy && <button className="btn btn-lg" onClick={() => act('addBot')}>Добавить бота</button>}
      {me.canRebuy && <button className="btn btn-lg btn-white" onClick={() => act('rebuy')}>Взять кредит у Хомуры <b>+{fmt(view.settings.startingStack)}</b></button>}
      {me.canShow && <button className="btn btn-lg" onClick={() => act('showCards')}>{view.seats[me.seatIdx]?.won ? 'Показать карты' : '«Я бы выиграл!» Показать карты'}</button>}
      {/* «Нет» крайняя справа: после отказа на её место ничего не встаёт, и двойной клик безвреден */}
      {g?.stage === 'offer' && g.playerId === view.meId && (
        <>
          <button className="btn btn-lg btn-white" title={`Угадаешь цвет джокера: удвоишь. Не угадаешь: вернётся ${GAMBLE_BACK}%`} onClick={() => act('gambleStart')}>Красное-чёрное ×2 <b>{fmt(g.stake)}</b></button>
          <button className="btn btn-lg" aria-label="Не играть в красное-чёрное" onClick={() => act('gambleCancel')}>Нет</button>
        </>
      )}
      {g?.stage === 'pick' && <span className="idle-note">{view.seats.find((s) => s?.playerId === g.playerId)?.name} выбирает джокера, {secs(view.deadline, now)} с</span>}
      {actor && <span className="idle-note">Ходит {actor.name}, {secs(view.deadline, now)} с</span>}
    </div>
  );
}

// ───────────────────────── чат ─────────────────────────

/** Шкала симпатии: как Хомура относится ко мне и что от этого меняется */
const MOODS: Record<Mood, { name: string; note: string; bribe: string }> = {
  [-2]: { name: 'Ты её бесишь', note: 'За взятку сдаёт втрое чаще', bribe: 'Ты её бесишь: сдаёт всему столу втрое чаще' },
  [-1]: { name: 'Дуется на тебя', note: 'За взятку сдаёт вдвое чаще', bribe: 'Дуется на тебя: сдаёт всему столу вдвое чаще' },
  0: { name: 'Присматривается к тебе', note: 'Любит щедрых и тех, кто отдаёт долги', bribe: 'Шепнёт его карту, но может соврать или открыть твою' },
  1: { name: 'Оттаивает', note: 'За взятку врёт реже', bribe: 'Оттаивает: шепнёт его карту и соврёт реже' },
  2: { name: 'Дере-дере', note: 'Шепчет за полцены и почти не врёт', bribe: 'Дере-дере: шепнёт за полцены и почти не соврёт' },
};

function Chat({ log, clockOffset, mood, dealer, open, setOpen }: { log: LogEntry[]; clockOffset: number; mood: Mood | null; dealer: ReactNode; open: boolean; setOpen: (v: boolean) => void }) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const items = useMemo(() => log.slice(-100), [log]);
  const last = items[items.length - 1];
  const line = useSpoken(log, clockOffset, true)?.entry; // свёрнутый чат на телефоне
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [last?.id, open]);
  return (
    <aside className={`chat ${open ? 'is-open' : ''}`} aria-label="Чат стола">
      <button className="chat-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <X /> : <MessageSquare />}
        <span>{open ? 'Свернуть чат' : line ? `${line.author ? `${line.author}: ` : ''}${line.text}` : 'Чат'}</span>
      </button>
      <div className="dealer">
        {dealer}
        <div className="mood">
          <p><b>{DEALER_NAME}</b> {mood === null ? 'Дилер' : MOODS[mood].name}</p>
          {mood !== null && <>
            <div className="mood-bar" role="img" aria-label={`Симпатия: ${mood + 3} из 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= mood + 3 ? 'is-on' : ''} />)}</div>
            <p className="mood-note">{MOODS[mood].note}</p>
          </>}
        </div>
      </div>
      <div className="chat-list" ref={listRef}>
        {items.map((e) => (
          <p key={e.id} className={`msg msg-${e.kind}`}>{e.author && <b>{e.author}</b>} {e.text}</p>
        ))}
      </div>
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) emit('chat', { text }); setText(''); }}>
        <input className="input" value={text} maxLength={200} placeholder="Сказать столу" aria-label="Сообщение" onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-icon" aria-label="Отправить" disabled={!text.trim()}><ArrowUp /></button>
      </form>
    </aside>
  );
}

// ───────────────────────── итоги вечера ─────────────────────────

const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10, h = n % 100;
  return `${fmt(n)} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
};
const AWARDS: { kind: AwardKind; title: string; nobody: string; text: (a: Award) => string }[] = [
  { kind: 'fish', title: 'Рыбка вечера', nobody: 'Никто не в минусе. Подозрительно', text: (a) => `Минус ${fmt(a.value)} за ${plural(a.extra, 'раздачу', 'раздачи', 'раздач')}` },
  { kind: 'bluff', title: 'Король блефа', nobody: 'Все играли честно. Скучно', text: (a) => `${plural(a.value, 'банк', 'банка', 'банков')} с пустой рукой, самый большой ${fmt(a.extra)}` },
  { kind: 'debt', title: 'Главный должник', nobody: 'Кредитов никто не брал', text: (a) => `Кредитов на ${fmt(a.value)}, ${a.extra > 0 ? `из них не отдано ${fmt(a.extra)}` : 'и всё возвращено'}` },
  { kind: 'bribe', title: 'Коррупционер', nobody: 'Хомуру никто не купил. Обидно', text: (a) => `${plural(a.extra, 'взятка', 'взятки', 'взяток')} на ${fmt(a.value)}` },
  { kind: 'sponsor', title: 'Спонсор стола', nobody: 'Никто никому ничего. Жадины', text: (a) => `Раздарено друзьям: ${fmt(a.value)}` },
];

function ResultsDialog({ results, face, onClose }: { results: ResultsView; face: (a: Award) => ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog results" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="results-title">
      <div className="results-body">
        <h2 id="results-title">Итоги вечера</h2>
        <ul>
          {AWARDS.map(({ kind, title, nobody, text }) => {
            const a = results.awards.find((x) => x.kind === kind);
            return (
              <li key={kind} className={a ? '' : 'is-nobody'}>
                <div className="results-face">{a && face(a)}</div>
                <div className="results-text"><span>{title}</span><b>{a ? a.name : 'Никто'}</b><p>{a ? text(a) : nobody}</p></div>
              </li>
            );
          })}
        </ul>
        <div className="dialog-actions"><button className="btn btn-white" onClick={onClose}>Закрыть</button></div>
      </div>
    </dialog>
  );
}

// ───────────────────────── настройки ─────────────────────────

function SettingsDialog({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const [s, setS] = useState(settings);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const num = (key: keyof Settings, label: string, unit?: string, hint?: string) => (
    <label className="setting">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <span className="setting-value"><input className="input" type="number" inputMode="numeric" value={s[key] as number} onChange={(e) => setS({ ...s, [key]: Number(e.target.value) })} /><i>{unit}</i></span>
    </label>
  );
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="settings-title">
      <form onSubmit={async (e) => { e.preventDefault(); if (await act('settings', s)) onClose(); }}>
        <h2 id="settings-title">Настройки стола</h2>
        <label className="setting">
          <span>Режим «Полупокер»<small>Каждый открывает столу одну карту</small></span>
          <input className="switch" type="checkbox" role="switch" checked={s.halfMode} onChange={(e) => setS({ ...s, halfMode: e.target.checked })} />
        </label>
        <fieldset>
          {num('smallBlind', 'Малый блайнд')}
          {num('bigBlind', 'Большой блайнд')}
          {num('startingStack', 'Стартовый стек', '', 'Столько же даёт кредит')}
        </fieldset>
        <fieldset>
          {num('turnTime', 'Время на ход', 'с')}
          {num('revealTime', 'Время на выбор карты', 'с')}
        </fieldset>
        <fieldset>
          {num('gambleOffer', 'Решиться на «Красное-чёрное»', 'с', 'Столько стол ждёт после победы')}
          {num('gambleTime', 'Угадать джокера', 'с', 'На выбор карты и цвета')}
        </fieldset>
        <fieldset>
          {num('sevenDeuceBounty', 'Баунти за победу с 7-2', 'ББ', '0 — выключено')}
          {num('bombPotEvery', 'Бомб-пот раз в N раздач', '', '0 — выключено')}
        </fieldset>
        <div className="dialog-actions">
          <button type="button" className="btn btn-quiet" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn btn-white">Сохранить</button>
        </div>
      </form>
    </dialog>
  );
}

let audioCtx: AudioContext | null = null;
function beep() {
  try {
    audioCtx ??= new AudioContext();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.frequency.value = 880;
    o.type = 'triangle';
    g.gain.setValueAtTime(0.15, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + 0.25);
  } catch { /* без звука */ }
}
