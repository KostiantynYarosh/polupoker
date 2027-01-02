import finderUrl from './face/finder.bin?url';

// Где в кадре камеры глаза. Метод и обученные данные — pico Ненада Маркуша (лицензия MIT, face/LICENSE.txt).
// Работает прямо в браузере за пару миллисекунд, картинка никуда не уходит.

/** Глаза и лицо в пикселях кадра: x, y — точка между глаз, size — сторона квадрата вокруг лица, light — насколько лицо освещено, от 0 до 1 */
export interface Eyes { x: number; y: number; size: number; light: number }
type Judge = (r: number, c: number, s: number, px: Uint8Array, w: number) => number;

const parse = (buf: ArrayBuffer): Judge => {
  const v = new DataView(buf), depth = v.getInt32(8, true), trees = v.getInt32(12, true), leaves = 2 ** depth, codes = new Int8Array(trees * leaves * 4), preds = new Float32Array(trees * leaves), stop = new Float32Array(trees);
  for (let t = 0, p = 16; t < trees; t++) {
    codes.set(new Int8Array(buf, p, 4 * leaves - 4), t * leaves * 4 + 4); p += 4 * leaves - 4;
    for (let i = 0; i < leaves; i++, p += 4) preds[t * leaves + i] = v.getFloat32(p, true);
    stop[t] = v.getFloat32(p, true); p += 4;
  }
  return (r, c, s, px, w) => {
    r *= 256; c *= 256;
    let sum = 0;
    for (let t = 0; t < trees; t++) {
      const root = t * leaves * 4; let i = 1;
      for (let d = 0; d < depth; d++) { const k = root + 4 * i; i = 2 * i + (px[((r + codes[k] * s) >> 8) * w + ((c + codes[k + 1] * s) >> 8)] <= px[((r + codes[k + 2] * s) >> 8) * w + ((c + codes[k + 3] * s) >> 8)] ? 1 : 0); }
      sum += preds[t * leaves + i - leaves];
      if (sum <= stop[t]) return -1;
    }
    return sum - stop[trees - 1];
  };
};

let judge: Judge | null = null, asked = false, pen: CanvasRenderingContext2D | null = null;
/** Загружает данные заранее; пока их нет, findEyes отвечает null */
export const loadFinder = () => { if (!asked) { asked = true; fetch(finderUrl).then((r) => r.arrayBuffer()).then((b) => { judge = parse(b); }).catch(() => { asked = false; }); } };

type Hit = [y: number, x: number, size: number, sure: number];
let past: Hit[][] = [], lastAt = 0;

/** Самое заметное лицо в кадре размером fw × fh или null. Соседние вызовы складываются: в шуме тёмной камеры лицо видно не на каждом кадре */
export function findEyes(from: CanvasImageSource, fw: number, fh: number): Eyes | null {
  pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!judge || !pen) return null;
  if (performance.now() - lastAt > 1500) past = [];
  lastAt = performance.now();
  const fresh: Hit[] = [];
  let px = new Uint8Array(), w = 0, h = 0, k = 1;
  for (const side of [320, 150]) { // мелкий кадр сам сглаживает шум
    k = Math.min(1, side / Math.max(fw, fh)); w = Math.round(fw * k); h = Math.round(fh * k); px = new Uint8Array(w * h);
    pen.canvas.width = w; pen.canvas.height = h; pen.imageSmoothingQuality = 'high'; pen.drawImage(from, 0, 0, w, h);
    const rgba = pen.getImageData(0, 0, w, h).data;
    for (let i = 0; i < px.length; i++) px[i] = (rgba[i * 4] * 2 + rgba[i * 4 + 1] * 7 + rgba[i * 4 + 2]) / 10;
    for (let s = Math.min(w, h) * 0.14; s <= Math.min(w, h); s *= 1.12) for (let r = s / 2 + 1, step = Math.max(1, s * 0.07); r < h - s / 2 - 1; r += step) for (let c = s / 2 + 1; c < w - s / 2 - 1; c += step) { const q = judge(r, c, s, px, w); if (q > 0) fresh.push([r / k, c / k, s / k, q]); }
  }
  past = [...past.slice(-5), fresh];
  // настоящее лицо находится много раз подряд, случайное пятно один
  const hits = past.flat();
  let best: Hit | null = null;
  for (const a of hits) {
    const near = hits.filter((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < a[2] * 0.25 && b[2] / a[2] < 1.4 && a[2] / b[2] < 1.4), q = near.reduce((n, b) => n + b[3], 0), mean = (i: number) => near.reduce((n, b) => n + b[i] * b[3], 0) / q;
    if (near.length > 1 && q > (best?.[3] ?? 4)) best = [mean(0), mean(1), mean(2), q];
  }
  if (!best) return null;
  const [y, x, size] = best;
  let light = 0, n = 0;
  for (let r = Math.round((y - size * 0.25) * k); r < (y + size * 0.3) * k; r++) for (let c = Math.round((x - size * 0.25) * k); c < (x + size * 0.25) * k; c++) { light += px[r * w + c] ?? 0; n++; }
  return { x, y: y - size * 0.11, size, light: light / n / 255 };
}
