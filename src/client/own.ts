// Своя картинка с компьютера или телефона. Фото ужимаем прямо здесь, гифку отправляем как есть, иначе она замрёт.
// Копия хранится в этом браузере: сервер держит картинки в памяти и после перезапуска попросит её снова.
import { AVATAR_MAX_MB, OWN_AVATAR } from '../shared/characters';
import { token } from './socket';

const SIDE = 900; // в лобби картинка во весь экран, за столом мельче
const urls = new Map<string, string>(); // id -> адрес копии из этого браузера
let mine: { id: string; blob: Blob } | null = null;

export const ownId = () => mine?.id ?? null;
const serverUrl = (id: string) => `/avatar/${OWN_AVATAR.exec(id)?.[1]}`;
export const ownUrl = (id: string) => urls.get(id) ?? serverUrl(id);

function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('polupoker', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('own');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const req = run(open.result.transaction('own', mode).objectStore('own'));
      req.onsuccess = () => { resolve(req.result); open.result.close(); };
      req.onerror = () => { reject(req.error); open.result.close(); };
    };
  });
}

function remember(id: string, blob: Blob) {
  if (mine && mine.id !== id) { URL.revokeObjectURL(urls.get(mine.id) ?? ''); urls.delete(mine.id); }
  mine = { id, blob };
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
}

/** Достаём картинку, выбранную в прошлый раз. В приватном окне её просто не будет */
export async function restoreOwn(): Promise<void> {
  try {
    const saved = await db<{ id: string; blob: Blob } | undefined>('readonly', (s) => s.get('avatar'));
    if (saved && OWN_AVATAR.test(saved.id)) remember(saved.id, saved.blob);
  } catch { /* хранилище недоступно */ }
}

/** Живая картинка: гифка или анимированный WebP */
function isAnimated(b: Uint8Array): boolean {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  return text(0, 4) === 'GIF8' || (text(8, 12) === 'WEBP' && text(12, 16) === 'VP8X' && (b[20] & 2) !== 0);
}

async function prepare(file: File): Promise<Blob> {
  const limit = AVATAR_MAX_MB * 1024 * 1024;
  if (isAnimated(new Uint8Array(await file.slice(0, 32).arrayBuffer()))) {
    if (file.size > limit) throw new Error(`Гифка весит ${Math.ceil(file.size / 1024 / 1024)} МБ, а можно до ${AVATAR_MAX_MB}`);
    return file;
  }
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Не получилось открыть. Подойдут JPG, PNG, WebP и GIF'); });
  const k = Math.min(1, SIDE / Math.min(img.width, img.height), 2 * SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#151515'; // под прозрачными PNG
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Не получилось обработать картинку'))), 'image/jpeg', 0.86));
}

async function send(blob: Blob): Promise<string> {
  const res = await fetch('/avatar', { method: 'POST', headers: { 'x-token': token, 'Content-Type': 'application/octet-stream' }, body: blob }).catch(() => null);
  const data = await res?.json().catch(() => null) as { id?: string; error?: string } | null;
  if (!data?.id) throw new Error(data?.error ?? 'Картинка не загрузилась. Проверь интернет и попробуй ещё раз');
  return data.id;
}

export async function addOwn(file: File): Promise<string> {
  const blob = await prepare(file);
  const id = await send(blob);
  remember(id, blob);
  await db('readwrite', (s) => s.put({ id, blob }, 'avatar')).catch(() => {});
  return id;
}

/** Перед тем как сесть за стол: сервер мог перезапуститься и забыть картинку */
export async function ensureOwn(id: string): Promise<void> {
  if (!mine || mine.id !== id) return;
  const there = await fetch(serverUrl(id), { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false);
  if (!there) await send(mine.blob);
}
