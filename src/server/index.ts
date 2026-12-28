import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Server, type Socket } from 'socket.io';
import { hasAvatar, serveAvatars } from './avatars';
import { Room, UserError } from './room';
import { BOT_CHARACTER } from '../shared/characters';
import type { Ack, ActionMsg, Settings, SignalMsg } from '../shared/types';

const PORT = Number(process.env.PORT ?? 3000);
const app = express();
const server = createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5 });

// ── свои картинки игроков; до статики, потому что та отвечает на любой адрес ──
serveAvatars(app, (token) => sessions.has(token), () => [...rooms.values()].flatMap((r) => r.characters()));

// ── статика (собранный клиент) ──
const clientDir = resolve('dist/client');
if (existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(join(clientDir, 'index.html')) : next()));
} else {
  app.get('/', (_req, res) => res.send('Клиент не собран. Для разработки открой http://localhost:5173 (npm run dev)'));
}

// ── сессии и комнаты ──
interface Session { playerId: string; roomCode: string | null }
const sessions = new Map<string, Session>(); // token -> session
const rooms = new Map<string, Room>();

function newCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    const code = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
    if (!rooms.has(code)) return code;
  }
}

function broadcast(room: Room) {
  const ids = io.sockets.adapter.rooms.get(room.code);
  if (!ids) return;
  for (const id of ids) {
    const sock = io.sockets.sockets.get(id);
    if (sock) sock.emit('state', room.viewFor(sock.data.playerId));
  }
}

const pending = new Set<Room>();
function scheduleBroadcast(room: Room) {
  if (pending.has(room)) return;
  pending.add(room);
  queueMicrotask(() => {
    pending.delete(room);
    if (rooms.get(room.code) === room) broadcast(room);
  });
}

function createRoom(hostId: string): Room {
  const code = newCode();
  const room: Room = new Room(code, hostId, {
    onChange: () => scheduleBroadcast(room),
    onLog: (e) => io.to(code).emit('log', e),
  });
  rooms.set(code, room);
  return room;
}

function cleanName(v: unknown): string {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return s || 'Аноним';
}
// pfp:<файл> — картинка из папки pfp; это только ключ, незнакомый клиент заменит картинкой бота.
// own:<отпечаток> — своя картинка, и она должна уже лежать на сервере
function cleanChar(v: unknown): string {
  const id = String(v ?? '');
  return /^pfp:[^/\\<>"]{1,120}$/u.test(id) || hasAvatar(id) ? id : BOT_CHARACTER;
}

function socketsOf(playerId: string, code: string): Socket[] {
  const ids = io.sockets.adapter.rooms.get(code) ?? new Set();
  return [...ids].map((id) => io.sockets.sockets.get(id)!).filter((s) => s?.data.playerId === playerId);
}

// ── видео через сервер: для пар, у которых WebRTC напрямую не пробился ──
const relays = new Map<string, Set<string>>(); // чья камера (playerId) -> кому слать (socket.id)
const MAX_FRAME = 60_000;

function setRelay(from: string, to: Socket, on: boolean) {
  const set = relays.get(from) ?? new Set<string>();
  const had = set.size > 0;
  if (on) set.add(to.id); else set.delete(to.id);
  if (set.size) relays.set(from, set); else relays.delete(from);
  if (had !== set.size > 0) for (const s of io.sockets.sockets.values()) if (s.data.playerId === from) s.emit('relayWanted', set.size > 0);
}

function forwardFrame(from: string, code: string, data: Buffer) {
  for (const id of relays.get(from) ?? []) {
    const to = io.sockets.sockets.get(id);
    if (!to?.rooms.has(code)) continue;
    // не больше трёх неподтверждённых кадров на зрителя, лишние выкидываем
    const inflight: Map<string, number> = (to.data.inflight ??= new Map());
    if ((inflight.get(from) ?? 0) >= 3) continue;
    inflight.set(from, (inflight.get(from) ?? 0) + 1);
    to.timeout(3000).emit('frame', { from, data }, () => inflight.set(from, (inflight.get(from) ?? 1) - 1));
  }
}

// ── музыка с ютуба ──
function parseVideoId(v: unknown): string | null {
  const text = String(v ?? '').trim().slice(0, 500);
  if (/^[\w-]{11}$/.test(text)) return text;
  return /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:.*[?&]v=|shorts\/|embed\/|live\/))([\w-]{11})(?![\w-])/i.exec(text)?.[1] ?? null;
}

/** Название трека; заодно узнаём, что видео есть и его можно встроить */
async function videoTitle(id: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`, { signal: AbortSignal.timeout(4000) });
  } catch {
    return 'Трек с YouTube'; // ютуб не ответил: пусть решает плеер, при ошибке фишки вернутся
  }
  if (res.status === 400 || res.status === 404) throw new UserError('Такого видео нет');
  if (res.status === 401 || res.status === 403) throw new UserError('Автор запретил включать это видео на других сайтах');
  const data = await res.json().catch(() => null) as { title?: unknown } | null;
  return String(data?.title ?? 'Трек с YouTube').slice(0, 100);
}

// ── авторизация по токену из localStorage ──
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string' || token.length < 10 || token.length > 100) return next(new Error('bad token'));
  let session = sessions.get(token);
  if (!session) {
    session = { playerId: randomBytes(8).toString('hex'), roomCode: null };
    sessions.set(token, session);
  }
  socket.data.playerId = session.playerId;
  socket.data.session = session;
  next();
});

io.on('connection', (socket) => {
  const session: Session = socket.data.session;
  const pid: string = session.playerId;
  const currentRoom = () => (session.roomCode ? rooms.get(session.roomCode) ?? null : null);

  const enter = (room: Room) => {
    session.roomCode = room.code;
    socket.join(room.code);
    socket.emit('logHistory', room.log);
    room.setConnected(pid, true);
    broadcast(room);
    if (relays.has(pid)) socket.emit('relayWanted', true);
  };

  // переподключение к своей комнате
  const r0 = currentRoom();
  if (r0 && r0.seatOf(pid) >= 0) enter(r0);
  else session.roomCode = null;

  // обёртка: ловим ошибки, отвечаем ack
  const on = <T>(event: string, fn: (data: T) => Ack | void | Promise<Ack | void>) => {
    socket.on(event, async (data: T, ack?: (a: Ack) => void) => {
      try {
        const res = (await fn(data)) ?? { ok: true };
        if (typeof ack === 'function') ack(res);
      } catch (e) {
        const error = e instanceof UserError ? e.message : 'Что-то сломалось';
        if (!(e instanceof UserError)) console.error(e);
        if (typeof ack === 'function') ack({ ok: false, error });
      }
    });
  };

  const room = () => {
    const r = currentRoom();
    if (!r) throw new UserError('Ты не в комнате');
    return r;
  };

  on<{ name: string; character: string }>('createRoom', (d) => {
    currentRoom()?.removePlayer(pid);
    const r = createRoom(pid);
    r.addPlayer(pid, cleanName(d?.name), cleanChar(d?.character));
    enter(r);
    return { ok: true, code: r.code };
  });

  on<{ code: string; name: string; character: string }>('joinRoom', (d) => {
    const code = String(d?.code ?? '').toUpperCase().trim();
    const r = rooms.get(code);
    if (!r) throw new UserError('Комната не найдена');
    const prev = currentRoom();
    if (prev && prev !== r) { prev.removePlayer(pid); socket.leave(prev.code); }
    r.addPlayer(pid, cleanName(d?.name), cleanChar(d?.character));
    enter(r);
    return { ok: true, code };
  });

  on('leaveRoom', () => {
    const r = currentRoom();
    if (!r) return;
    r.removePlayer(pid);
    for (const s of socketsOf(pid, r.code)) { s.leave(r.code); s.emit('left'); }
    session.roomCode = null;
  });

  on('start', () => room().start(pid));
  on('pause', () => room().pause(pid));
  on('resume', () => room().resume(pid));
  on('restart', () => room().restart(pid));
  on('addBot', () => room().addBot(pid));
  on<{ playerId: string }>('kick', (d) => {
    const r = room();
    r.kick(pid, String(d?.playerId));
    for (const s of socketsOf(String(d?.playerId), r.code)) { s.leave(r.code); s.emit('left'); }
  });
  on<Partial<Settings>>('settings', (d) => room().updateSettings(pid, d ?? {}));
  on<ActionMsg>('action', (d) => room().act(pid, d));
  on<{ index: number }>('reveal', (d) => room().reveal(pid, Number(d?.index)));
  on('rebuy', () => room().rebuy(pid));
  on<{ amount: number }>('repay', (d) => room().repay(pid, d?.amount));
  on<{ toId: string }>('bribe', (d) => room().bribe(pid, String(d?.toId)));
  on('results', () => room().showResults(pid));
  on('gambleStart', () => room().gambleStart(pid));
  on<{ pick: number; color: string }>('gamblePick', (d) => room().gamblePick(pid, d?.pick, d?.color));
  on('gambleCancel', () => room().gambleCancel(pid));
  on('showCards', () => room().showCards(pid));
  on<{ text: string }>('chat', (d) => room().chat(pid, d?.text));
  on<{ on: boolean }>('autoCall', (d) => room().setAutoCall(pid, Boolean(d?.on)));
  on<{ on: boolean }>('cam', (d) => room().setCam(pid, Boolean(d?.on)));

  on<{ toId: string; amount: number }>('gift', (d) => room().gift(pid, String(d?.toId), d?.amount));
  let ordering = false;
  on<{ url: string }>('playTrack', async (d) => {
    const videoId = parseVideoId(d?.url);
    if (!videoId) throw new UserError('Нужна ссылка на видео с YouTube');
    if (ordering) throw new UserError('Секунду, прошлый трек ещё ищется');
    const r = room();
    r.requireTrackMoney(pid);
    ordering = true;
    try { r.playTrack(pid, videoId, await videoTitle(videoId)); } finally { ordering = false; }
  });
  on<{ id: number; duration: number }>('trackInfo', (d) => room().trackInfo(pid, Number(d?.id), Number(d?.duration)));
  on<{ id: number }>('trackFailed', (d) => room().trackFailed(pid, Number(d?.id)));
  on<{ id: number }>('skipTrack', (d) => room().skipTrack(pid, Number(d?.id)));

  // WebRTC-сигналинг: пересылаем offer/answer/ice другому игроку той же комнаты
  socket.on('signal', (msg: SignalMsg) => {
    const r = currentRoom();
    if (!r || !msg || typeof msg.to !== 'string' || r.seatOf(msg.to) < 0) return;
    for (const s of socketsOf(msg.to, r.code)) s.emit('signal', { from: pid, data: msg.data });
  });

  socket.on('relay', (msg: { from: string; on: boolean }) => {
    const r = currentRoom();
    if (typeof msg?.from !== 'string' || msg.from === pid) return;
    // отписаться можно всегда, подписаться — только на соседа по столу
    if (!msg.on) { if (relays.get(msg.from)?.has(socket.id)) setRelay(msg.from, socket, false); return; }
    if (r && r.seatOf(msg.from) >= 0) setRelay(msg.from, socket, true);
  });
  let frameAt = 0;
  socket.on('frame', (data: unknown, ack?: () => void) => {
    if (typeof ack === 'function') ack();
    const r = currentRoom();
    const now = Date.now();
    if (!r || !Buffer.isBuffer(data) || data.length > MAX_FRAME || now - frameAt < 30) return;
    frameAt = now;
    forwardFrame(pid, r.code, data);
  });

  socket.on('disconnect', () => {
    for (const [from, set] of relays) if (set.has(socket.id)) setRelay(from, socket, false);
    const r = currentRoom();
    if (!r) return;
    if (socketsOf(pid, r.code).length === 0) r.setConnected(pid, false);
  });
});

// уборка пустых комнат
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    const idle = r.humansConnected() === 0 && now - r.lastActivity > 30 * 60_000;
    if (!r.hasHumans() || idle) {
      r.dispose();
      rooms.delete(code);
    }
  }
}, 60_000);

server.listen(PORT, () => {
  console.log(`Полупокер запущен: http://localhost:${PORT}`);
});
