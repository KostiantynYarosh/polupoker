import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { cardName } from '../shared/cards';
import type { Card, JokerColor } from '../shared/types';
import jokerArt from './art/joker.svg?raw';
import { BOT_URL, picture } from './avatars';
import { Suit } from './icons';
import { mesh } from './webcam';

/**
 * Все карты лицом белые. Чёрная (dark) бывает только в режиме «Полупокер»: её видит один владелец.
 * null — чужая закрытая карта, рисуется пустой чёрной. whisper — карта со слов Поли-тян: может оказаться враньём.
 * leaked — моя карта, которую Поли-тян открыла столу: белая она и так, поэтому на ней глаз.
 */
export function CardView({ card, open = true, dark, whisper, leaked, size = 'seat' }: { card: Card | null; open?: boolean; dark?: boolean; whisper?: boolean; leaked?: boolean; size?: 'seat' | 'board' | 'pick' }) {
  if (card === null) return <div className={`card card-${size} is-blank`} role="img" aria-label="Закрытая карта" />;
  const suit = card[1];
  const red = suit === 'h' || suit === 'd';
  const name = cardName(card);
  return (
    <div
      className={`card card-${size} ${whisper ? 'is-whisper' : dark && !open ? 'is-private' : 'is-open'} ${red ? 'is-red' : ''}`}
      role="img"
      aria-label={whisper ? `Поли-тян шепнула: ${name}` : `${name}, ${open ? 'видят все' : 'видишь только ты'}`}
    >
      <span className="rank">{card[0] === 'T' ? '10' : card[0]}</span>
      <Suit suit={suit} />
      {leaked && <span className="card-eye"><Eye /></span>}
    </div>
  );
}

const frame = (box: string) => ({ __html: jokerArt.replace(/viewBox="[^"]*"/, `viewBox="${box}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"`) });
const JOKER_FULL = frame('-990 195 633 934');
const JOKER_FACE = frame('-800 285 420 545');

/** Джокер из «Красного-чёрного». color null — ещё лежит рубашкой вверх. close — крупно лицо, для мелких карт */
export function JokerCard({ color, picked, close }: { color: JokerColor | null; picked: boolean; close?: boolean }) {
  const cls = `card card-board is-joker ${picked ? 'is-picked' : ''}`;
  if (!color) return <div className={`${cls} is-blank`} role="img" aria-label="Закрытый джокер" />;
  return (
    <div
      className={`${cls} is-open ${color === 'red' ? 'is-red' : ''}`}
      role="img"
      aria-label={color === 'red' ? 'Красный джокер' : 'Чёрный джокер'}
      dangerouslySetInnerHTML={close ? JOKER_FACE : JOKER_FULL}
    />
  );
}

/** Картинка игрока: из папки pfp, своя или бота, если свою сервер потерял. tight — крупный план лица */
export function Avatar({ character, tight }: { character: string; tight?: boolean }) {
  const { url, focus: { x, y, zoom } } = picture(character);
  const at = `${x}% ${y}%`;
  return <img className="portrait picture" src={url} alt="" draggable={false} onError={(e) => { if (url !== BOT_URL) e.currentTarget.src = BOT_URL; }} style={{ objectPosition: at, transformOrigin: at, transform: tight && zoom > 1 ? `scale(${zoom})` : undefined }} />;
}

export function Video({ stream, mirror }: { stream: MediaStream; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} className={`cam ${mirror ? 'is-mirror' : ''}`} autoPlay playsInline muted />;
}

/** Видео, которое идёт кадрами через сервер, когда напрямую не пробилось */
export function RelayVideo({ id }: { id: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let busy = false, gone = false;
    const draw = async (data: ArrayBuffer) => {
      if (busy) return;
      busy = true;
      try {
        const img = await createImageBitmap(new Blob([data]));
        const c = ref.current;
        if (c && !gone) {
          if (c.width !== img.width || c.height !== img.height) { c.width = img.width; c.height = img.height; }
          c.getContext('2d')?.drawImage(img, 0, 0);
        }
        img.close();
      } catch { /* битый кадр пропускаем */ } finally { busy = false; }
    };
    const off = mesh.onFrame(id, draw);
    return () => { gone = true; off(); };
  }, [id]);
  return <canvas ref={ref} className="cam" />;
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <span className="wordmark-private">Полу</span><span className="wordmark-open">покер</span>
    </span>
  );
}

/** Опасное действие в два нажатия вместо системного окна */
export function ConfirmButton({ onConfirm, children, ask, className = 'btn' }: { onConfirm: () => void; children: ReactNode; ask: string; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button className={`${className} ${armed ? 'is-armed' : ''}`} onClick={() => (armed ? onConfirm() : setArmed(true))} onBlur={() => setArmed(false)}>
      {armed ? ask : children}
    </button>
  );
}

/** Тикающее «сейчас» */
export function useNow(intervalMs = 200) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function fmt(n: number): string {
  return n.toLocaleString('ru-RU');
}
