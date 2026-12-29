// Геометрия стола в пикселях: места никогда не вылезают за сцену, а игроки
// распределяются равномерно под их реальное число.
import { useLayoutEffect, useState, type RefObject } from 'react';

export interface Point { x: number; y: number }

export function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

const clamp = (min: number, v: number, max: number) => Math.max(min, Math.min(max, v));

// Телефон: места — крупные плитки с видео, между верхними рядами и моим свободная полоса под борд.
// top — сколько плиток в верхних рядах, сверху вниз; left/right — сколько сидит рядом со мной.
interface Grid { top: number[]; left: number; right: number }
const GRIDS: Record<number, Grid[]> = {
  0: [{ top: [], left: 0, right: 0 }],
  1: [{ top: [1], left: 0, right: 0 }],
  2: [{ top: [2], left: 0, right: 0 }],
  3: [{ top: [2], left: 0, right: 1 }, { top: [3], left: 0, right: 0 }],
  4: [{ top: [2], left: 1, right: 1 }, { top: [2, 2], left: 0, right: 0 }],
  5: [{ top: [3], left: 1, right: 1 }, { top: [3, 2], left: 0, right: 0 }],
  6: [{ top: [4], left: 1, right: 1 }, { top: [2, 2], left: 1, right: 1 }],
  7: [{ top: [4], left: 2, right: 1 }, { top: [3, 2], left: 1, right: 1 }],
};
const GAP = 5, EDGE = 2, LINE = 29; // LINE — рамка плитки и строка с ником под видео

/** Из возможных рассадок берётся та, где камера крупнее всего */
function layoutPhone(n: number, w: number, h: number, waiting: boolean) {
  const boardH = Math.round(clamp(44, Math.min(((w - 48) / 5) * 1.4, h * 0.15), 76));
  const band = waiting ? 126 : boardH + 44;
  const best = GRIDS[Math.max(0, n - 1)].map((grid) => {
    const rows = Math.max(2, grid.top.length + 1);
    const cols = Math.max(1, grid.left + 1 + grid.right, ...grid.top);
    const free = (h - band - EDGE * 2 - GAP * (rows - 2)) / rows - LINE;
    const tileW = Math.min((w - EDGE * 2 - GAP * (cols - 1)) / cols, Math.max(free, 44) * 1.6, 250);
    return { grid, tileW: Math.floor(tileW), face: Math.floor(clamp(44, free, tileW * 1.1)) };
  }).sort((a, b) => b.tileW * b.face - a.tileW * a.face)[0];

  const { grid, tileW, face } = best;
  const tileH = face + LINE;
  // крайние плитки ряда прижаты к краям экрана, одиночная стоит по центру
  const inRow = (i: number, count: number, y: number): Point => {
    const from = EDGE + tileW / 2;
    return { x: count === 1 ? w / 2 : from + ((w - from * 2) * i) / (count - 1), y };
  };
  const topY = (r: number) => EDGE + tileH / 2 + r * (tileH + GAP);
  const myY = h - EDGE - tileH / 2;
  const mine = grid.left + 1 + grid.right;
  const lower = grid.top.slice(1).map((_, i) => i + 1);

  // по часовой от меня: налево, вверх по левому краю, верхний ряд, вниз по правому краю
  const places: Point[] = [
    inRow(grid.left, mine, myY),
    ...Array.from({ length: grid.left }, (_, i) => inRow(grid.left - 1 - i, mine, myY)),
    ...[...lower].reverse().map((r) => inRow(0, 2, topY(r))),
    ...Array.from({ length: grid.top[0] ?? 0 }, (_, i) => inRow(i, grid.top[0], topY(0))),
    ...lower.map((r) => inRow(1, 2, topY(r))),
    ...Array.from({ length: grid.right }, (_, i) => inRow(mine - 1 - i, mine, myY)),
  ];

  const topEnd = grid.top.length ? topY(grid.top.length - 1) + tileH / 2 : 0;
  return {
    tall: true,
    center: { x: w / 2, y: (topEnd + myY - tileH / 2) / 2 },
    seats: places.map((seat) => ({ seat, z: 2 })),
    vars: {
      '--face': `${face}px`, '--seat-w': `${tileW}px`, '--board': `${boardH}px`,
      '--hole': `${Math.round(clamp(30, face * 0.38, 46))}px`, '--hole-me': `${Math.round(clamp(34, Math.min(face * 0.5, (tileW - 36) / 1.4), 64))}px`,
      '--inset-x': `${Math.min(tileW / 2, w * 0.2)}px`, '--inset-y': `${tileH / 2}px`,
    },
  };
}

// ── широкий экран: любого игрока можно растянуть, остальные раздвигаются ──

const MAX_SCALE = 6;
const BIGGER = 1.35; // во столько раз камеры крупнее тесной рассадки, если есть место
const SHAPES = [1, 0.8, 0.6, 0.45]; // 1 — места по овалу, меньше — ближе к углам стола
const INSET = 6; // рамка и поля плитки вокруг видео
/** Как игрок растянут: во сколько раз и, если тянули за угол, где середина плитки (доли стола) */
export interface Want { s: number; x?: number; y?: number }
interface Box extends Point { w: number; h: number }
/** Размер видео растянутого игрока; у обычных мест его нет */
export interface Big { w: number; h: number; tileW: number }

const hits = (a: Box, b: Box, gapX: number, gapY = gapX) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gapX && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gapY;

function wideTable(n: number, w: number, h: number, repay: boolean) {
  const small = Math.round(clamp(40, Math.min(h * 0.145, w * 0.085), 108)); // так помещаются и восемь человек
  const holeH = Math.round(small * 0.66);
  const board = Math.round(clamp(54, h * 0.155, 116));
  const pad = 6;

  // что нельзя закрывать: реплику дилера, борд, банк и кнопку долга
  const top = h / 2 - (board + 105) / 2;
  const table: Box[] = [
    { x: w / 2, y: top + 24, w: 300, h: 48 },
    { x: w / 2, y: top + 62 + board / 2, w: board * 3.5 + 32, h: board },
    { x: w / 2, y: top + 90 + board, w: 140, h: 30 },
  ];
  const debtButton: Box = { x: w - 98, y: h - 21, w: 196, h: 42 };
  const keep = repay ? [...table, debtButton] : table;

  const push = (v: number, shape: number) => (Math.abs(v) < 1e-9 ? 0 : Math.sign(v) * Math.abs(v) ** shape);
  const seatsFor = (face: number, shape: number) => {
    const seatW = Math.round(face + holeH * 0.7 * 2 + 28), seatH = face + 62;
    const base = Array.from({ length: n }, (_, k): Point => {
      if (k === 0) return { x: w / 2, y: h - seatH / 2 - pad };
      const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
      return { x: w / 2 + push(Math.cos(a), shape) * (w / 2 - seatW / 2 - pad * 3), y: h / 2 + push(Math.sin(a), shape) * (h / 2 - seatH / 2 - pad) };
    });
    return { face, seatW, seatH, base };
  };
  /** Камеры крупнее, пока плитки не мешают ни друг другу, ни картам на столе */
  const roomy = ({ seatW, seatH, base }: ReturnType<typeof seatsFor>) => {
    const boxes = base.map((p): Box => ({ ...p, w: seatW, h: seatH }));
    return boxes.every((a, i) => ![...table, debtButton].some((b) => hits(a, b, 2)) && !boxes.some((b, j) => j > i && hits(a, b, 2)));
  };
  const pick = () => {
    for (let face = Math.round(small * BIGGER); face > small; face -= 2) {
      for (const shape of SHAPES) {
        const seats = seatsFor(face, shape);
        if (roomy(seats)) return seats;
      }
    }
    return seatsFor(small, 1);
  };
  const normal = pick(), compact = seatsFor(small, 1);
  type Seats = typeof normal;

  // видео из квадрата плавно становится 4:3, как снимает камера
  const video = (s: number): Big => {
    const vh = normal.face * s, vw = vh * (1 + clamp(0, (s - 1) / 0.6, 1) / 3);
    return { w: Math.round(vw), h: Math.round(vh), tileW: Math.round(Math.max(compact.seatW, vw + 12)) };
  };

  const arrange = (wants: Want[], { base, seatW, seatH }: Seats): Point[] | null => {
    const scales = wants.map((x) => x.s);
    const home = wants.map(({ s, x, y }, i): Point => (s > 1 && x !== undefined && y !== undefined ? { x: x * w, y: y * h } : base[i]));
    const big = scales.map((_, i) => i).filter((i) => scales[i] > 1).sort((a, b) => scales[b] - scales[a]);
    const ring = (i: number) => Math.min(...big.map((b) => Math.min(Math.abs(b - i), n - Math.abs(b - i))));
    // сначала растянутые, потом я, потом остальные: от соседей растянутых к дальним
    const small = scales.map((_, i) => i).filter((i) => scales[i] <= 1).sort((a, b) => (a === 0 ? -1 : b === 0 ? 1 : ring(a) - ring(b)));
    const order = [...big, ...small];
    const tight = keep.length + big.length; // обычные места и так стоят вплотную, а 3 px высоты у них в запасе
    const spots: Box[] = [];
    let tries = 24;

    const inOrder = () => {
      const a = spots.map((p) => Math.atan2(p.y - h / 2, p.x - w / 2));
      return a.filter((v, i) => a[(i + 1) % n] < v).length <= 1;
    };
    const place = (at: number, taken: Box[]): boolean => {
      if (at === n) return inOrder() || (tries--, false);
      const i = order[at], v = scales[i] > 1 ? video(scales[i]) : null, size = v ? { w: v.tileW, h: v.h + 62 } : { w: seatW, h: seatH };
      const [x0, x1, y0, y1] = [size.w / 2, w - size.w / 2, size.h / 2, h - size.h / 2];
      if (x1 < x0 || y1 < y0) return false;
      // ближайшее свободное место: своё или вплотную к тому, что уже стоит
      const xs = new Set([clamp(x0, home[i].x, x1), clamp(x0, base[i].x, x1), x0, x1]), ys = new Set([clamp(y0, home[i].y, y1), clamp(y0, base[i].y, y1), y0, y1]);
      for (const o of taken) for (const side of [-1, 1]) {
        xs.add(o.x + side * ((o.w + size.w) / 2 + GAP));
        ys.add(o.y + side * ((o.h + size.h) / 2 + GAP));
      }
      const free: (Box & { far: number })[] = [];
      for (const x of xs) if (x >= x0 && x <= x1) for (const y of ys) if (y >= y0 && y <= y1) {
        const box = { x, y, ...size };
        if (!taken.some((o, j) => (at >= big.length && j >= tight ? hits(box, o, 0, -3) : hits(box, o, GAP - 0.5)))) free.push({ ...box, far: (x - home[i].x) ** 2 + (y - home[i].y) ** 2 });
      }
      free.sort((a, b) => a.far - b.far);
      if (!free.length) tries--;
      for (const box of at < big.length ? free : free.slice(0, 1)) {
        spots[i] = box;
        if (place(at + 1, [...taken, box])) return true;
        if (tries <= 0) return false;
      }
      return false;
    };
    return place(0, keep) ? spots.map(({ x, y }) => ({ x, y })) : null;
  };

  /** Рассадка при таких размерах или null, если так не помещается. Если тесно, обычные места ужимаются */
  const solve = (wants: Want[]): { points: Point[]; seats: Seats } | null => {
    for (const seats of normal.face > small ? [normal, compact] : [normal]) {
      const points = arrange(wants, seats);
      if (points) return { points, seats };
    }
    return null;
  };

  return { table, normal, holeH, board, pad, video, solve };
}

type WideTable = ReturnType<typeof wideTable>;
const FINE = 80; // шагов размера на одну обычную высоту: около пикселя
const STUBBORN = 36; // на столько шагов надо перетянуть упор, чтобы плитка переехала

/** Самый большой подходящий шаг не больше want: сначала крупно, потом точно */
function largest(want: number, ok: (step: number) => boolean) {
  for (let step = want; step > FINE; step -= 8) {
    if (!ok(step)) continue;
    for (let up = Math.min(want, step + 7); up > step; up--) if (ok(up)) return up;
    return step;
  }
  return FINE;
}

/** Размер по кнопке: не больше want, на своём месте */
export function fitScale(w: number, h: number, wants: Want[], k: number, want: number, repay: boolean): Want {
  const table = wideTable(wants.length, w, h, repay);
  const at = (step: number) => wants.map((x, i) => (i === k ? { s: step / FINE } : x));
  return { s: largest(Math.round(clamp(1, want, MAX_SCALE) * FINE), (step) => !!table.solve(at(step))) / FINE };
}

/** Одно перетаскивание за угол: sx, sy — какой угол тянут, anchor — противоположный угол видео, extra — высота подписей плитки */
export function pullCorner(w: number, h: number, wants: Want[], k: number, repay: boolean, { sx, sy, anchor, extra }: { sx: number; sy: number; anchor: Point; extra: number }) {
  const table: WideTable = wideTable(wants.length, w, h, repay);
  const known = new Map<number, Point | null>();
  const want = (step: number): Want => {
    const v = table.video(step / FINE);
    const left = (sx > 0 ? anchor.x : anchor.x - v.w) - INSET, top = (sy > 0 ? anchor.y : anchor.y - v.h) - INSET;
    return { s: step / FINE, x: (left + v.tileW / 2) / w, y: (top + (v.h + extra) / 2) / h };
  };
  /** Насколько столу пришлось отодвинуть плитку от курсора; null — такой размер не помещается */
  const shift = (step: number) => {
    let d = known.get(step);
    if (d === undefined) {
      const me = want(step), spot = table.solve(wants.map((x, i) => (i === k ? me : x)))?.points[k];
      d = spot ? { x: spot.x - me.x! * w, y: spot.y - me.y! * h } : null;
      known.set(step, d);
    }
    return d;
  };
  // перескок: плитка упёрлась в карты или соседа, и ближайшее свободное место уже в стороне
  const hops = (a: number, b: number) => {
    const p = shift(a), q = shift(b);
    return !!p && !!q && a !== FINE && b !== FINE && Math.hypot(p.x - q.x, p.y - q.y) > 24 + Math.abs(a - b) * 3;
  };
  let now = Math.round(wants[k].s * FINE);

  return (to: Point): { want: Want; hop: boolean } => {
    // размер, при котором угол ближе всего к курсору
    let near = FINE, best = Infinity;
    for (let step = FINE; step <= MAX_SCALE * FINE; step++) {
      const v = table.video(step / FINE);
      const d = (anchor.x + sx * v.w - to.x) ** 2 + (anchor.y + sy * v.h - to.y) ** 2;
      if (d < best) { best = d; near = step; }
    }
    // идём к нему мелкими шагами: до упора плитка держится места, дальше переезжает, только если тянут всерьёз
    const goal = largest(near, (step) => shift(step) !== null), dir = Math.sign(goal - now);
    let at = now, held = now, hop = false;
    while (at !== goal) {
      const next = at + dir * Math.min(4, Math.abs(goal - at));
      at = next;
      if (shift(at) === null) continue;
      if (!hops(held, at)) { held = at; continue; }
      if (Math.abs(near - held) < STUBBORN) break;
      held = at; hop = true;
    }
    now = held;
    return { want: want(now), hop };
  };
}

// где на картинке за столом лицо, в долях её размера; ratio — ширина к высоте
const ART = {
  corner: { ratio: 704 / 1368, x: 0.47, y: 0.155, w: 0.46, h: 0.24 }, // отзеркалена в стилях
  left: { ratio: 767 / 1312, x: 0.44, y: 0.23, w: 0.28, h: 0.2 },
  right: { ratio: 831 / 1174, x: 0.58, y: 0.295, w: 0.28, h: 0.25 },
};
export type ArtSide = keyof typeof ART;
export interface ArtSpot { left: number; top: number; width: number; height: number }

/** Где стоят персонажи за столом: один всегда в левом нижнем углу и занимает место, оставшееся до соседки, двум другим лицо попадает в просвет между игроками и картами. На телефоне просветов нет */
export function artSpots(n: number, w: number, h: number): Partial<Record<ArtSide, ArtSpot>> {
  if (w < 700 || h <= 0) return {};
  const { normal: { base, seatW, seatH }, table } = wideTable(n, w, h, false);
  const full = h * ART.corner.ratio, cornerFace: Box = { x: full * ART.corner.x, y: h * ART.corner.y, w: full * ART.corner.w, h: h * ART.corner.h };
  const least = h * 0.55 * ART.corner.ratio; // мельче угловая не бывает
  const free = (spot: ArtSpot) => spot.left + spot.width * 0.12; // слева у картинки пустые поля
  const taken = [...base.map((p): Box => ({ ...p, w: seatW, h: seatH })), ...table, cornerFace];
  const over = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));
  const spot = (side: 'left' | 'right'): ArtSpot | undefined => {
    const art = ART[side];
    let cheapest = Infinity, best: ArtSpot | undefined;
    // шесть и больше: просветы уже, можно стать помельче
    for (const scale of n > 5 ? [1.1, 1, 0.9, 0.8, 0.7] : [1.1, 1, 0.9]) {
      const height = h * scale, width = height * art.ratio, face: Box = { x: 0, y: 0, w: width * art.w, h: height * art.h };
      for (face.x = face.w / 2; face.x <= w - face.w / 2; face.x += 12) {
        const left = face.x - width * art.x;
        if (left < 0 || left + width > w || (side === 'left' ? face.x > w / 2 || left + width * 0.12 < least : face.x < w / 2)) continue;
        for (face.y = height * art.y; face.y <= h * 0.45; face.y += 12) {
          const top = face.y - height * art.y;
          if (top + height < h * 0.7) continue; // не висит в воздухе
          const hidden = taken.reduce((sum, b) => sum + over(face, b), 0) / (face.w * face.h);
          // при равном просвете: крупнее, ближе к своему краю и повыше
          const cost = hidden * 10 + (1.1 - scale) * 1.6 + (side === 'left' ? face.x / w : 1 - face.x / w) * 3 + (face.y / h) * 0.8;
          if (cost < cheapest) { cheapest = cost; best = { left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) }; }
        }
      }
    }
    return best;
  };
  const left = spot('left');
  const width = Math.min(h * 0.8 * ART.corner.ratio, left ? Math.max(least, free(left)) : least), height = width / ART.corner.ratio;
  return { corner: { left: 0, top: Math.round(h - height), width: Math.round(width), height: Math.round(height) }, left, right: spot('right') };
}

export function layoutTable(n: number, w: number, h: number, waiting = false, wants: Want[] = [], repay = false) {
  if (w < 700) return { ...layoutPhone(n, w, h, waiting), bigs: [] as (Big | null)[], fitted: wants };

  const { normal, holeH, board, pad, video, solve } = wideTable(n, w, h, repay);
  let points = normal.base, seats = normal, fitted = wants.map((): Want => ({ s: 1 }));
  if (wants.some((x) => x.s > 1)) {
    // окно сжали или подсели люди: растянутые уменьшаются ровно настолько, чтобы всем хватило места
    for (let f = 10; f > 0; f--) {
      const tight = wants.map((x) => ({ ...x, s: 1 + (x.s - 1) * (f / 10) }));
      const found = solve(tight);
      if (found) { points = found.points; seats = found.seats; fitted = tight; break; }
    }
  }
  const { face, seatW, seatH } = seats;

  return {
    // нижние места рисуются поверх верхних, чтобы ставка на верхнем краю не пряталась
    tall: false, center: { x: w / 2, y: h / 2 }, seats: points.map((seat) => ({ seat, z: 2 + Math.round((seat.y / (h || 1)) * 10) })),
    bigs: fitted.map(({ s }) => (s > 1 ? video(s) : null)), fitted,
    vars: {
      '--face': `${face}px`, '--hole': `${holeH}px`, '--hole-me': `${holeH}px`, '--seat-w': `${seatW}px`,
      '--board': `${board}px`, '--inset-x': `${seatW / 2 + pad}px`, '--inset-y': `${seatH / 2 + pad}px`,
    },
  };
}
