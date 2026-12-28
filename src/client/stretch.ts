// Растягивание игроков на широком экране: взял камеру за угол и потянул. У каждого свои размеры, стол их не знает.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { fitScale, pullCorner, type Want } from './layout';
import { load, save } from './socket';

const KEY = 'pp-sizes';
const MOVED = 4; // короче — это обычный клик
const GLIDE = 220; // мс на переезд плитки, которая упёрлась
export const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
export type Corner = (typeof CORNERS)[number];
type Sizes = Record<string, Want>;

function stored(): Sizes {
  try {
    const all = Object.entries(JSON.parse(load(KEY, '{}')) as Record<string, Want | number>);
    return Object.fromEntries(all.map(([id, v]) => [id, typeof v === 'number' ? { s: v } : v] as const).filter(([, v]) => v?.s > 1));
  } catch { return {}; }
}

export function useStretch(ids: string[], size: { w: number; h: number }, repay: boolean) {
  const [sizes, setSizes] = useState<Sizes>(stored);
  const [dragging, setDragging] = useState<{ id: string; cursor: string; glide?: boolean } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => { if (!dragging) save(KEY, JSON.stringify(Object.fromEntries(Object.entries(sizes).slice(-30)))); }, [sizes, dragging]);

  const put = (id: string, want: Want) => setSizes(({ [id]: _, ...rest }) => (want.s > 1 ? { ...rest, [id]: want } : rest));

  /** Размер по кнопке. fitted — как игроки растянуты на экране сейчас */
  const resize = (id: string, s: number, fitted: Want[]) => put(id, fitScale(size.w, size.h, fitted, ids.indexOf(id), s, repay));

  /** Взяли камеру за угол или просто за картинку: угол идёт за курсором, противоположный стоит */
  const grab = (e: PointerEvent<HTMLElement>, id: string, fitted: Want[], corner?: Corner) => {
    if (e.button !== 0 || !e.isPrimary) return;
    stop.current?.();
    const seat = e.currentTarget.closest<HTMLElement>('.seat')!;
    const stage = seat.parentElement!.getBoundingClientRect();
    const face = seat.querySelector('.face')!.getBoundingClientRect();
    const extra = seat.offsetHeight - face.height;
    const { clientX, clientY, pointerId } = e;
    const k = ids.indexOf(id);
    let pull: ((p: { clientX: number; clientY: number }) => ReturnType<ReturnType<typeof pullCorner>>) | null = null;
    let last: globalThis.PointerEvent | null = null;
    let frame = 0, glide = 0;

    const start = (m: globalThis.PointerEvent) => {
      // взяли за картинку: маленькую растим туда, куда тянут, большую — за ближайший угол
      const dx = corner ? 0 : fitted[k].s > 1 ? clientX - face.left - face.width / 2 : m.clientX - clientX;
      const dy = corner ? 0 : fitted[k].s > 1 ? clientY - face.top - face.height / 2 : m.clientY - clientY;
      const sx = corner ? (corner.endsWith('e') ? 1 : -1) : dx < 0 ? -1 : 1;
      const sy = corner ? (corner.startsWith('s') ? 1 : -1) : dy < 0 ? -1 : 1;
      const [left, top, right, bottom] = [face.left - stage.left, face.top - stage.top, face.right - stage.left, face.bottom - stage.top];
      const to = pullCorner(size.w, size.h, fitted, k, repay, { sx, sy, extra, anchor: { x: sx > 0 ? left : right, y: sy > 0 ? top : bottom } });
      const held = { x: sx > 0 ? right : left, y: sy > 0 ? bottom : top };
      pull = (p) => to({ x: held.x + p.clientX - clientX, y: held.y + p.clientY - clientY });
      setSizes((all) => ({ ...all, ...Object.fromEntries(ids.map((x, i) => [x, fitted[i]] as const).filter(([, v]) => v.s > 1)) }));
      setDragging({ id, cursor: sx === sy ? 'nwse' : 'nesw' });
    };
    const apply = () => {
      frame = 0;
      if (!pull || !last) return;
      const { want, hop } = pull(last);
      put(id, want);
      if (!hop) return;
      clearTimeout(glide);
      setDragging((d) => d && { ...d, glide: true });
      glide = window.setTimeout(() => setDragging((d) => d && { ...d, glide: false }), GLIDE);
    };
    const onMove = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      if (!pull && Math.hypot(m.clientX - clientX, m.clientY - clientY) < MOVED) return;
      if (!pull) start(m);
      last = m;
      frame ||= requestAnimationFrame(apply); // не чаще, чем рисует экран
    };
    const end = (m?: Event) => {
      if (m instanceof globalThis.PointerEvent && m.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stop.current = null;
      if (!pull) return;
      cancelAnimationFrame(frame);
      apply();
      clearTimeout(glide);
      setDragging(null);
      // после перетаскивания браузер пришлёт клик: он не должен открыть меню игрока
      const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', eat, true);
      setTimeout(() => window.removeEventListener('click', eat, true), 0);
    };
    stop.current = end;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return { wants: ids.map((id): Want => sizes[id] ?? { s: 1 }), dragging, grab, resize };
}
