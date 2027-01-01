import { memo, useEffect, useRef } from 'react';
import type { LogEntry, Mood } from '../shared/types';
import sheet from './art/homura.json';

// Дилер Хомура в колонке чата. Кадры собраны из анимаций scripts/homura.py, картинка подключена в стилях.

type Clip = keyof typeof sheet.clips;
/** номер кадра на листе и сколько миллисекунд он стоит */
type Frames = number[][];
const clips: Record<Clip, Frames> = sheet.clips;

/** То же самое в худи. Чего здесь нет, того она в худи не делает */
const HOODIE: Partial<Record<Clip, Clip>> = { idle: 'hoodieIdle', talk: 'hoodieTalk', blush: 'hoodieBlush', earLeft: 'hoodieEarLeft', earRight: 'hoodieEarRight' };
const HOODIE_OFF = [...clips.hoodieOn].reverse().map(([frame]) => [frame, 100]);

/** Чем занимается, пока молчит: чаще всего дёргает ушами */
const HABITS: Clip[] = ['earLeft', 'earRight', 'earLeft', 'earRight', 'earLeft', 'earRight', 'sideEye', 'yawn'];

// на носочки от радости встаёт дважды и быстрее, чем от скуки
const HOP = [...clips.hop, ...clips.hop].map(([frame, ms]) => [frame, ms / 2.5]);
// кубик висит в воздухе и исчезает так же, как появился
const HOVER = clips.cube.slice(-4);
const CUBE = [...clips.cube, ...HOVER, ...HOVER, ...HOVER, ...clips.cube.slice(1, -4).reverse()];

/** Реплика, которой больше стольких мс, уже не к месту: так молчат старые, когда садишься за стол */
const FRESH = 12000;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Рот двигается, пока реплику читают, а потом видно, что она об этом думает */
function speech({ text, face }: LogEntry, hoodie: boolean): Frames {
  let left = Math.min(3000, 1000 + text.length * 25);
  const talk = clips[hoodie ? 'hoodieTalk' : 'talk'].filter(([, ms]) => (left -= ms) > -ms);
  const look = face && (hoodie ? HOODIE[face] : face);
  // первый кадр у всех — просто поза, после речи он лишний
  return [...talk, ...(look === 'hop' ? HOP : look ? clips[look].slice(1) : [])];
}

/** mood — как она относится ко мне: если дуется, сидит в худи. busy — весь экран занят врезкой, реакция подождёт. bored — игра стоит */
export const Homura = memo(function Homura({ mood, spoken, clockOffset, busy, bored }: { mood: Mood | null; spoken: { entry: LogEntry; at: number } | null; clockOffset: number; busy: boolean; bored: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const hoodie = mood !== null && mood < 0;
  const now = useRef({ hoodie, busy, bored, clockOffset });
  now.current = { hoodie, busy, bored, clockOffset }; // поправка часов чуть меняется с каждым обновлением стола
  const line = useRef<LogEntry | null>(null); // ещё не сказала или не договорила
  const nudge = useRef(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let dressed = now.current.hoodie, changing = false;
    let rested = Date.now(), patience = Math.random();
    const calm = still();

    const show = (frame: number) => { ref.current!.style.backgroundPosition = `${-(frame % sheet.cols) * sheet.w}px ${-Math.floor(frame / sheet.cols) * sheet.h}px`; };
    const play = (frames: Frames, done?: () => void) => {
      let i = 0;
      const step = () => {
        if (i === frames.length) { done?.(); next(); return; }
        const [frame, ms] = frames[i++];
        show(frame);
        timer = setTimeout(step, ms);
      };
      step();
    };
    const next = () => {
      const { hoodie, busy, bored, clockOffset } = now.current;
      if (calm) { show(clips[hoodie ? 'hoodieIdle' : 'idle'][0][0]); return; }
      if (hoodie !== dressed) {
        dressed = hoodie;
        changing = true;
        play(hoodie ? clips.hoodieOn : HOODIE_OFF, () => { changing = false; });
        return;
      }
      const said = line.current;
      if (said && !busy) {
        if (Date.now() - (said.ts - clockOffset) < FRESH) { play(speech(said, dressed), () => { line.current = null; rested = Date.now(); }); return; }
        line.current = null;
      }
      if (Date.now() - rested > (bored ? 6000 + patience * 8000 : 20000 + patience * 25000)) {
        rested = Date.now();
        patience = Math.random();
        const habit = HABITS[Math.floor(Math.random() * HABITS.length)];
        if (bored && !dressed) { play(CUBE); return; }
        play(clips[dressed ? HOODIE[habit] ?? 'hoodieEarLeft' : habit]);
        return;
      }
      play(clips[dressed ? 'hoodieIdle' : 'idle']);
    };
    // одевается всегда до конца, остальное можно прервать
    nudge.current = () => { if (!changing) { clearTimeout(timer); next(); } };
    next();
    return () => { clearTimeout(timer); nudge.current = () => {}; };
  }, []);

  useEffect(() => {
    if (!spoken) return;
    line.current = spoken.entry;
    nudge.current();
  }, [spoken?.entry.id]);
  useEffect(() => { nudge.current(); }, [hoodie, busy]);

  return <div ref={ref} className="homura" aria-hidden="true" />;
});
