import { useEffect, type RefObject } from 'react';
import type { FaceDetector } from '@mediapipe/tasks-vision';
import model from './art/face.tflite?url';
import { avatarEyes, picture } from './avatars';

// Где у победителя глаза: на вебке их находит распознавание лица, прямо в браузере, видео никуда не уходит.

/** Глаза в долях исходного кадра: левый на картинке x, y, потом правый */
export type Eyes = [number, number, number, number];

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'; // большие файлы тянем с CDN, а не через интернет хозяина стола
let loading: Promise<FaceDetector | null> | null = null;

/** Загружает распознавание один раз. Не вышло — играем без него, лазеры светят из обычных точек */
export function loadEyes(): Promise<FaceDetector | null> {
  return (loading ??= (async () => {
    try {
      const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
      const found = await FaceDetector.createFromOptions(await FilesetResolver.forVisionTasks(WASM), { baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.4 });
      // первый запуск самый долгий, пусть пройдёт сейчас, а не посреди куша
      const blank = document.createElement('canvas');
      blank.width = blank.height = 128;
      blank.getContext('2d')!.fillRect(0, 0, 128, 128);
      found.detect(blank);
      return found;
    } catch {
      setTimeout(() => { loading = null; }, 60000); // нет сети: попробуем позже
      return null;
    }
  })());
}

type Media = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;
const sizeOf = (m: Media): [number, number] => (m instanceof HTMLVideoElement ? [m.videoWidth, m.videoHeight] : m instanceof HTMLImageElement ? [m.naturalWidth, m.naturalHeight] : [m.width, m.height]);

function find(detector: FaceDetector, media: Media): Eyes | null {
  const [w, h] = sizeOf(media);
  if (!w || !h || (media instanceof HTMLVideoElement && media.readyState < 2)) return null;
  // лиц в кадре несколько: берём самое крупное
  const size = (d: { boundingBox?: { width: number; height: number } }) => (d.boundingBox ? d.boundingBox.width * d.boundingBox.height : 0);
  const face = detector.detect(media).detections.sort((a, b) => size(b) - size(a))[0];
  if (!face || face.keypoints.length < 2) return null;
  const [a, b] = face.keypoints;
  return a.x <= b.x ? [a.x, a.y, b.x, b.y] : [b.x, b.y, a.x, a.y];
}

/** Переводит глаза из кадра в круг с лицом: кадр обрезан по кругу, свой ещё и отзеркален, а картинка приближена */
function place(eyes: Eyes, media: Media, box: HTMLElement, zoom: number, character: string): Eyes {
  const [vw, vh] = sizeOf(media), W = box.offsetWidth, H = box.offsetHeight, s = Math.max(W / vw, H / vh);
  const still = media instanceof HTMLImageElement;
  const focus = still ? picture(character).focus : { x: 50, y: 50, zoom: 1 }, fx = focus.x / 100, fy = focus.y / 100;
  const at = (x: number, y: number): [number, number] => {
    let X = (W - vw * s) * fx + x * vw * s, Y = (H - vh * s) * fy + y * vh * s;
    X = fx * W + (X - fx * W) * focus.zoom; Y = fy * H + (Y - fy * H) * focus.zoom;
    if (media.classList.contains('is-mirror')) X = W - X;
    return [(W / 2 + (X - W / 2) * zoom) / W, (H / 2 + (Y - H / 2) * zoom) / H];
  };
  const p = at(eyes[0], eyes[1]), q = at(eyes[2], eyes[3]);
  return p[0] <= q[0] ? [...p, ...q] : [...q, ...p];
}

const keep = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Пока идёт куш, ведёт лазеры (.win-eyes) за глазами лица из круга рядом (.win-orb) */
export function useEyes(root: RefObject<HTMLElement | null>, character: string) {
  useEffect(() => {
    let gone = false, frame = 0, timer = 0, eyes: Eyes | null = null, source: Media | null = null;
    const pairs = () => [...(root.current?.querySelectorAll<HTMLElement>('.win-eyes') ?? [])].flatMap((beams) => {
      const orb = beams.previousElementSibling as HTMLElement | null, media = orb?.querySelector<Media>('video, canvas, img');
      return orb && media ? [{ beams, orb, media }] : [];
    });

    const look = (detector: FaceDetector) => {
      if (gone) return;
      const from = performance.now(), media = pairs().map((p) => p.media).find((m) => sizeOf(m)[0] > 0 && !(m instanceof HTMLVideoElement && m.readyState < 2));
      let next: Eyes | null = null;
      try { if (media) next = find(detector, media); } catch { return; }
      if (media && next) {
        // чуть сглаживаем, чтобы лучи не дрожали
        eyes = eyes && source === media ? (eyes.map((v, i) => v + (next[i] - v) * 0.65) as Eyes) : next;
        source = media;
      }
      if (media instanceof HTMLImageElement) return; // картинка не двигается
      timer = window.setTimeout(look, Math.max(50, (performance.now() - from) * 2), detector); // слабому телефону реже
    };

    const aim = () => {
      frame = requestAnimationFrame(aim);
      for (const { beams, orb, media } of pairs()) {
        const known = (media instanceof HTMLImageElement ? avatarEyes(character) : null) ?? eyes;
        if (!known || !sizeOf(media)[0] || !orb.offsetWidth) continue;
        const zoom = new DOMMatrix(getComputedStyle(media.parentElement!).transform).a || 1;
        const [lx, ly, rx, ry] = place(known, media, orb, zoom, character);
        const set = (name: string, v: number) => beams.style.setProperty(name, `${(keep(v, 0.03, 0.97) * 100).toFixed(2)}%`);
        set('--lx', lx); set('--ly', ly); set('--rx', rx); set('--ry', ry);
        beams.style.setProperty('--near', keep(Math.hypot(rx - lx, ry - ly) / 0.26, 0.4, 1.5).toFixed(3)); // лицо далеко: и свечение меньше
      }
    };
    frame = requestAnimationFrame(aim);
    if (!avatarEyes(character) || pairs().some((p) => !(p.media instanceof HTMLImageElement))) void loadEyes().then((d) => d && look(d));
    return () => { gone = true; cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [root, character]);
}
