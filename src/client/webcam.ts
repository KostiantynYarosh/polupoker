// Вебки: WebRTC mesh (каждый с каждым), сигналинг через socket.io.
// Если напрямую не пробилось, кадры идут через сервер игры (relay): хуже качеством, зато из любой сети.
// Паттерн «perfect negotiation» — без гонок, кто кому первым шлёт offer.
import { useEffect, useState } from 'react';
import { socket } from './socket';
import type { SignalMsg } from '../shared/types';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
];
const MAX_BITRATE = 250_000;
const HD_BITRATE = 700_000; // тому, кто растянул мою камеру
const SMALL_SIDE = 320; // остальным столько по длинной стороне
const HD_ASK = 4000, HD_LEASE = 12_000; // просьба о чёткой картинке повторяется, а забытая сама истекает
const RELAY_AFTER = 4000; // столько ждём прямое видео
const STALE = 3000;
const FRAME_MS = 80;
const FRAME_SIDE = 320;

interface Peer {
  pc: RTCPeerConnection;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  sender: RTCRtpSender | null;
  queue: Promise<void>;
  fails: number;
  bytes: number;
  /** когда последний раз пришло прямое видео */
  mediaAt: number;
  /** с какого момента ждём прямое видео; 0 — не ждём */
  waitFrom: number;
  relay: boolean;
  /** до какого времени этот игрок просит мою камеру в полном размере */
  hdUntil: number;
  hdAskedAt: number;
}

class Mesh {
  myId = '';
  local: MediaStream | null = null;
  private streams = new Map<string, MediaStream>();
  private cams = new Set<string>();
  private live = new Set<string>();
  private large = new Set<string>();
  private frames = new Map<string, { at: number; data: ArrayBuffer }>();
  private painters = new Map<string, Set<(data: ArrayBuffer) => void>>(); // одну камеру могут рисовать сразу в двух местах
  // отправка своих кадров через сервер
  private wanted = false;
  private source: HTMLVideoElement | null = null;
  private canvas = document.createElement('canvas');
  private timer = 0;
  private inflight = 0;
  private encoding = false;
  private format = 'image/webp';
  private peers = new Map<string, Peer>();
  private listeners = new Set<() => void>();

  constructor() {
    socket.on('signal', (m: { from: string; data: SignalMsg['data'] }) => this.onSignal(m.from, m.data));
    socket.on('relayWanted', (on: boolean) => { this.wanted = !!on; this.pump(); });
    socket.on('frame', (m: { from: string; data: ArrayBuffer }, ack?: () => void) => {
      ack?.();
      const fresh = this.relayed(m.from);
      this.frames.set(m.from, { at: Date.now(), data: m.data });
      this.painters.get(m.from)?.forEach((fn) => fn(m.data));
      if (!fresh) this.notify();
    });
    // новое соединение с сервером: он забыл, кому нужны кадры
    socket.on('connect', () => { this.wanted = false; this.pump(); for (const p of this.peers.values()) p.relay = false; });
    setInterval(() => this.check(), 1000);
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
  private notify() { for (const fn of this.listeners) fn(); }

  /** Прямое видео игрока, если оно сейчас действительно идёт */
  direct(id: string) { return this.live.has(id) ? this.streams.get(id) : undefined; }
  /** Идут ли кадры этого игрока через сервер */
  relayed(id: string) { return Date.now() - (this.frames.get(id)?.at ?? 0) < STALE; }
  onFrame(id: string, fn: (data: ArrayBuffer) => void) {
    const all = this.painters.get(id) ?? new Set();
    this.painters.set(id, all.add(fn));
    const last = this.frames.get(id);
    if (last) fn(last.data);
    return () => { all.delete(fn); };
  }

  /** Раз в секунду: идёт ли прямое видео, и не пора ли просить кадры через сервер */
  private async check() {
    let changed = false;
    for (const [id, p] of [...this.peers]) {
      this.checkHd(id, p);
      if (!this.cams.has(id)) {
        p.waitFrom = 0;
        this.setRelay(id, p, false);
        this.frames.delete(id);
        changed = this.live.delete(id) || changed;
        continue;
      }
      let bytes = 0;
      try { (await p.pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp') bytes += s.bytesReceived ?? 0; }); } catch { /* соединение закрыто */ }
      if (this.peers.get(id) !== p) continue;
      const now = Date.now();
      if (bytes > p.bytes) p.mediaAt = now;
      p.bytes = bytes;
      const live = now - p.mediaAt < STALE;
      if (live !== this.live.has(id)) { live ? this.live.add(id) : this.live.delete(id); changed = true; }
      if (live) { p.waitFrom = 0; this.setRelay(id, p, false); continue; }
      p.waitFrom ||= now;
      if (now - p.waitFrom >= RELAY_AFTER || p.pc.connectionState === 'failed') this.setRelay(id, p, true);
      const frame = this.frames.get(id);
      if (frame && now - frame.at >= STALE) { this.frames.delete(id); changed = true; }
    }
    if (changed) this.notify();
  }

  /** Чьи камеры растянуты у меня на экране: их просим слать чётче */
  setLarge(ids: string[]) {
    this.large = new Set(ids);
    for (const [id, p] of this.peers) this.checkHd(id, p);
  }

  private checkHd(id: string, p: Peer) {
    const now = Date.now();
    if (this.large.has(id) && this.cams.has(id) && now - p.hdAskedAt >= HD_ASK) { p.hdAskedAt = now; this.send(id, { type: 'hd' }); }
    this.tune(p); // проверяется каждую секунду: пока соединение ставится, браузер может отказать
  }

  /** Полный размер только тому, кто растянул камеру: иначе на восьмерых не хватит канала */
  private tune(p: Peer) {
    const params = p.sender?.getParameters();
    if (!p.sender || !params?.encodings?.length) return;
    const { width = 0, height = 0 } = p.sender.track?.getSettings() ?? {};
    const hd = p.hdUntil > Date.now();
    const maxBitrate = hd ? HD_BITRATE : MAX_BITRATE;
    const scale = hd ? 1 : Math.max(1, Math.max(width, height) / SMALL_SIDE);
    const now = params.encodings[0];
    if (now.maxBitrate === maxBitrate && Math.abs((now.scaleResolutionDownBy ?? 1) - scale) < 0.01) return;
    now.maxBitrate = maxBitrate;
    now.scaleResolutionDownBy = scale;
    p.sender.setParameters(params).catch(() => {});
  }

  private setRelay(id: string, p: Peer, on: boolean) {
    if (p.relay === on || !socket.connected) return;
    p.relay = on;
    socket.emit('relay', { from: id, on });
  }

  /** Шлём свои кадры на сервер, пока они кому-то нужны и камера включена */
  private pump() {
    const stream = this.wanted ? this.local : null;
    if (!stream) {
      clearInterval(this.timer);
      this.timer = 0;
      this.source?.remove();
      this.source = null;
      return;
    }
    if (!this.source) {
      // iOS не проигрывает видео вне страницы, поэтому держим его невидимым в документе
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.autoplay = true;
      v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
      document.body.append(v);
      this.source = v;
    }
    if (this.source.srcObject !== stream) { this.source.srcObject = stream; this.source.play().catch(() => {}); }
    if (!this.timer) this.timer = window.setInterval(() => this.shoot(), FRAME_MS);
  }

  private shoot() {
    const v = this.source;
    // не больше трёх кадров в пути: на слабой сети падает частота, а не растёт задержка
    if (!v?.videoWidth || this.encoding || this.inflight >= 3 || !socket.connected) return;
    const k = Math.min(1, FRAME_SIDE / Math.max(v.videoWidth, v.videoHeight));
    this.canvas.width = Math.round(v.videoWidth * k);
    this.canvas.height = Math.round(v.videoHeight * k);
    this.canvas.getContext('2d')!.drawImage(v, 0, 0, this.canvas.width, this.canvas.height);
    this.encoding = true;
    this.canvas.toBlob(async (blob) => {
      this.encoding = false;
      if (!blob) return;
      if (blob.type !== this.format) { this.format = 'image/jpeg'; return; } // Safari не умеет сжимать в webp
      const data = await blob.arrayBuffer();
      this.inflight++;
      socket.timeout(3000).emit('frame', data, () => { this.inflight--; });
    }, this.format, 0.5);
  }

  /** Держим соединения ровно с этими игроками; cam — включена ли у игрока камера */
  sync(myId: string, players: { id: string; cam: boolean }[]) {
    this.myId = myId;
    this.cams = new Set(players.filter((p) => p.cam).map((p) => p.id));
    const want = new Set(players.map((p) => p.id));
    for (const id of [...this.peers.keys()]) if (!want.has(id)) this.close(id);
    for (const id of want) if (!this.peers.has(id)) this.create(id);
  }

  async setLocal(stream: MediaStream | null) {
    this.local = stream;
    const track = stream?.getVideoTracks()[0] ?? null;
    for (const p of this.peers.values()) {
      if (p.sender) { await p.sender.replaceTrack(track).catch(() => {}); if (track) this.tune(p); }
      else if (track && stream) this.attach(p, track, stream);
    }
    this.pump();
    this.notify();
  }

  private attach(p: Peer, track: MediaStreamTrack, stream: MediaStream) {
    p.sender = p.pc.addTrack(track, stream);
    this.tune(p);
  }

  private create(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const p: Peer = { pc, polite: this.myId < id, makingOffer: false, ignoreOffer: false, sender: null, queue: Promise.resolve(), fails: 0, bytes: 0, mediaAt: 0, waitFrom: 0, relay: false, hdUntil: 0, hdAskedAt: 0 };
    this.peers.set(id, p);

    pc.onicecandidate = (e) => { if (e.candidate) this.send(id, { type: 'ice', candidate: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      this.streams.set(id, e.streams[0] ?? new MediaStream([e.track]));
      e.track.onunmute = () => this.check();
    };
    pc.onnegotiationneeded = async () => {
      try {
        p.makingOffer = true;
        await pc.setLocalDescription();
        this.send(id, { type: 'offer', sdp: pc.localDescription!.sdp });
      } catch (e) {
        console.warn('webrtc offer', e);
      } finally {
        p.makingOffer = false;
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState !== 'failed') return;
      // первый раз пробуем сразу, дальше реже: картинка уже идёт через сервер
      setTimeout(() => { if (pc.connectionState === 'failed') pc.restartIce(); }, p.fails++ ? 15_000 : 0);
    };

    const track = this.local?.getVideoTracks()[0];
    if (track && this.local) this.attach(p, track, this.local);
    return p;
  }

  private close(id: string) {
    const p = this.peers.get(id);
    if (p) this.setRelay(id, p, false);
    p?.pc.close();
    this.peers.delete(id);
    this.streams.delete(id);
    this.live.delete(id);
    this.frames.delete(id);
    this.notify();
  }

  private send(to: string, data: SignalMsg['data']) {
    socket.emit('signal', { to, data });
  }

  private onSignal(from: string, data: SignalMsg['data']) {
    if (!this.myId || !from) return;
    if (data.type === 'hd') {
      const known = this.peers.get(from);
      if (known) { known.hdUntil = Date.now() + HD_LEASE; this.checkHd(from, known); }
      return;
    }
    const p = this.peers.get(from) ?? this.create(from);
    p.queue = p.queue.then(() => this.process(from, data)).catch((e) => console.warn('webrtc', e));
  }

  private async process(from: string, data: Exclude<SignalMsg['data'], { type: 'hd' }>) {
    let p = this.peers.get(from);
    if (!p) return;
    if (data.type === 'ice') {
      try { await p.pc.addIceCandidate(data.candidate as RTCIceCandidateInit); }
      catch (e) { if (!p.ignoreOffer) console.warn('ice', e); }
      return;
    }
    const desc: RTCSessionDescriptionInit = { type: data.type, sdp: data.sdp };
    const collision = desc.type === 'offer' && (p.makingOffer || p.pc.signalingState !== 'stable');
    p.ignoreOffer = !p.polite && collision;
    if (p.ignoreOffer) return;
    try {
      await p.pc.setRemoteDescription(desc);
    } catch (e) {
      if (desc.type !== 'offer') throw e;
      // собеседник перезагрузил страницу — пересоздаём соединение
      this.close(from);
      p = this.create(from);
      await p.pc.setRemoteDescription(desc);
    }
    if (desc.type === 'offer') {
      await p.pc.setLocalDescription();
      this.send(from, { type: 'answer', sdp: p.pc.localDescription!.sdp });
    }
  }
}

export const mesh = new Mesh();

export function useMesh() {
  const [, setV] = useState(0);
  useEffect(() => mesh.subscribe(() => setV((v) => v + 1)), []);
  return mesh;
}

export async function startCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 20 }, facingMode: 'user' },
    audio: false,
  });
}

export function stopCamera() {
  mesh.local?.getTracks().forEach((t) => t.stop());
  return mesh.setLocal(null);
}
