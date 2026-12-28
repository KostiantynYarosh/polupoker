// Музыка стола: ютуб-плеер в верхней панели. Что и до какого момента играет, решает сервер.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { SkipForward, Volume2, VolumeX } from 'lucide-react';
import { TRACK_COST, TRACK_MAX_SEC, type TableView, type TrackView } from '../shared/types';
import { fmt } from './components';
import { act, emit, load, save, socket, toast } from './socket';

/* eslint-disable @typescript-eslint/no-explicit-any */
let api: Promise<any> | null = null;
function loadApi(): Promise<any> {
  return (api ??= new Promise((resolve, reject) => {
    const w = window as any;
    if (w.YT?.Player) return resolve(w.YT);
    w.onYouTubeIframeAPIReady = () => resolve(w.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; s.remove(); reject(new Error('youtube')); };
    document.head.append(s);
  }));
}

export function useVolume() {
  const [volume, setVolume] = useState(() => { const v = Number(load('pp-vol', '40')); return v >= 0 && v <= 100 ? v : 40; });
  return [volume, (v: number) => { save('pp-vol', String(v)); setVolume(v); }] as const;
}

const PLAYING = 1, BUFFERING = 3;

/** Айфон не слушается setVolume, а mute понимает */
function applyVolume(p: any, volume: number) {
  p.setVolume(volume);
  if (volume) p.unMute(); else p.mute();
}

/**
 * Плеер живёт всё время, пока открыт стол, и переиспользуется между треками:
 * телефон разрешает звук только после нажатия, и новый плеер спрашивал бы каждый раз.
 */
export function MusicPlayer({ track, clockOffset, volume }: { track: TrackView | null; clockOffset: number; volume: number }) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<any>(null);
  const live = useRef({ track, clockOffset, volume, reported: 0, synced: 0 });
  Object.assign(live.current, { track, clockOffset, volume });

  const position = () => {
    const { track: t, clockOffset: o } = live.current;
    return t ? Math.max(0, (Date.now() + o - t.startedAt) / 1000) : 0;
  };
  const start = () => {
    const p = player.current, t = live.current.track;
    if (!p) return;
    if (!t) { p.stopVideo(); return; }
    applyVolume(p, live.current.volume);
    live.current.synced = 0;
    // первые секунды не режем: это просто задержка связи
    p.loadVideoById({ videoId: t.videoId, startSeconds: position() > 3 ? position() : 0 });
  };

  useEffect(() => {
    if (!track) { player.current?.stopVideo(); return; }
    let gone = false;
    if (player.current) start();
    else {
      loadApi().then((YT) => {
        if (gone || player.current || !box.current) return;
        const el = document.createElement('div');
        box.current.replaceChildren(el);
        const p = new YT.Player(el, {
          width: '100%', height: '100%',
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => { player.current = p; start(); },
            onStateChange: (e: { data: number }) => {
              const s = live.current, t = s.track;
              if (e.data !== PLAYING || !t || p.getVideoData?.().video_id !== t.videoId) return;
              const duration = p.getDuration();
              if (duration > 0 && s.reported !== t.id) { s.reported = t.id; socket.emit('trackInfo', { id: t.id, duration }); }
              // подтягиваемся к остальным, но не чаще раза в 10 секунд, чтобы не дёргать слабую сеть
              if (Date.now() - s.synced > 10_000 && Math.abs(p.getCurrentTime() - position()) > 4) { s.synced = Date.now(); p.seekTo(position(), true); }
            },
            onError: () => {
              const t = live.current.track;
              if (!t) return;
              toast('Этот трек у тебя не играет');
              socket.emit('trackFailed', { id: t.id }); // сервер послушает только того, кто заказал
            },
          },
        });
      }).catch(() => toast('YouTube не загрузился, музыки не будет'));
    }
    const hint = setTimeout(() => {
      const state = player.current?.getPlayerState?.();
      if (player.current && state !== PLAYING && state !== BUFFERING) toast('Играет музыка. Нажми на видео вверху, чтобы включить у себя');
    }, 5000);
    return () => { gone = true; clearTimeout(hint); };
  }, [track?.id]);

  useEffect(() => { if (player.current) applyVolume(player.current, volume); }, [volume]);
  useEffect(() => () => { player.current?.destroy?.(); player.current = null; }, []);

  return <div className={`music-player ${track ? '' : 'is-off'}`} ref={box} />;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const left = (t: TrackView, now: number) => clock(Math.min(TRACK_MAX_SEC, Math.max(0, Math.ceil((t.endsAt - now) / 1000))));

export function NowPlaying({ track, now }: { track: TrackView; now: number }) {
  return <span className="music-now"><b>{track.title}</b><span>{track.by}, ещё {left(track, now)}</span></span>;
}

export function MusicPanel({ view, now, volume, setVolume, onClose }: { view: TableView; now: number; volume: number; setVolume: (v: number) => void; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { track, queue } = view;
  const stack = view.me ? view.seats[view.me.seatIdx]?.stack ?? 0 : 0;
  const poor = stack < TRACK_COST;

  const order = async () => {
    setBusy(true);
    setError('');
    const res = await emit('playTrack', { url });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setUrl('');
    onClose();
  };

  return (
    <section className="music-panel" aria-label="Музыка">
      {track && (
        <div className="music-track">
          <NowPlaying track={track} now={now} />
          {view.hostId === view.meId && (
            <button className="btn btn-icon" aria-label="Выключить этот трек" title="Выключить этот трек" onClick={() => act('skipTrack', { id: track.id })}><SkipForward /></button>
          )}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); if (url.trim() && !busy && !poor) order(); }}>
        <input className="input" value={url} placeholder="Ссылка на YouTube" aria-label="Ссылка на YouTube" autoComplete="off" spellCheck={false} aria-invalid={!!error}
          onChange={(e) => { setUrl(e.target.value); setError(''); }} />
        <button className="btn btn-white" disabled={!url.trim() || busy || poor}>{busy ? 'Ищу…' : `${track ? 'В очередь' : 'Включить'} за ${fmt(TRACK_COST)}`}</button>
      </form>
      <p className={`music-note ${error ? 'is-error' : ''}`} role="status">{error || (poor ? `Нужно ${fmt(TRACK_COST)} фишек, у тебя ${fmt(stack)}` : 'Услышат все за столом. Играет до 3 минут')}</p>
      {queue.length > 0 && <ol className="music-queue">{queue.map((t) => <li key={t.id}><b>{t.title}</b> <span>{t.by}</span></li>)}</ol>}
      <label className="music-volume">
        {volume ? <Volume2 /> : <VolumeX />}
        <input className="slider" type="range" min={0} max={100} value={volume} aria-label="Громкость у меня" style={{ '--fill': `${volume}%` } as CSSProperties} onChange={(e) => setVolume(Number(e.target.value))} />
      </label>
    </section>
  );
}
