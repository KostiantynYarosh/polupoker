// Свои картинки игроков. Живут в памяти, как и столы: после перезапуска браузер хозяина присылает картинку снова.
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { createHash } from 'node:crypto';
import { AVATAR_MAX_MB, OWN_AVATAR } from '../shared/characters';

const MB = 1024 * 1024;
const STORE_MAX = 200 * MB;
const PER_TOKEN = 12; // загрузок за десять минут с одного браузера

interface Picture { body: Buffer; type: string; used: number }
const store = new Map<string, Picture>();
const uploads = new Map<string, number[]>();

/** Тип определяем по первым байтам, а не по словам браузера: SVG и HTML сюда попасть не должны */
export function sniff(b: Buffer): string | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  const head = b.toString('latin1', 0, 12);
  if (/^GIF8[79]a/.test(head)) return 'image/gif';
  if (/^RIFF[\s\S]{4}WEBP$/.test(head)) return 'image/webp';
  return null;
}

/** Есть ли у сервера такая картинка. Спросили — значит, ещё нужна */
export function hasAvatar(character: string): boolean {
  const pic = store.get(OWN_AVATAR.exec(character)?.[1] ?? '');
  if (pic) pic.used = Date.now();
  return !!pic;
}

/** Место кончилось: выкидываем самые давние из тех, что сейчас не за столами */
function makeRoom(need: number, inUse: Set<string>): boolean {
  let total = need;
  for (const p of store.values()) total += p.body.length;
  for (const [id, p] of [...store].sort((a, b) => a[1].used - b[1].used)) {
    if (total <= STORE_MAX) break;
    if (inUse.has(`own:${id}`)) continue;
    store.delete(id);
    total -= p.body.length;
  }
  return total <= STORE_MAX;
}

export function serveAvatars(app: Express, known: (token: string) => boolean, inUse: () => Iterable<string>) {
  const allow = (req: Request, res: Response, next: NextFunction) => {
    const token = String(req.headers['x-token'] ?? '');
    if (!known(token)) return void res.status(403).json({ error: 'Обнови страницу и попробуй ещё раз' });
    const now = Date.now();
    const recent = (uploads.get(token) ?? []).filter((t) => now - t < 600_000);
    if (recent.length >= PER_TOKEN) return void res.status(429).json({ error: 'Слишком часто меняешь картинки. Подожди пару минут' });
    uploads.set(token, [...recent, now]);
    next();
  };

  app.post('/avatar', allow, express.raw({ type: () => true, limit: AVATAR_MAX_MB * MB }), (req, res) => {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const type = sniff(body);
    if (!type) return void res.status(415).json({ error: 'Это не похоже на картинку. Подойдут JPG, PNG, WebP и GIF' });
    const id = createHash('sha256').update(body).digest('hex').slice(0, 32);
    if (!store.has(id) && !makeRoom(body.length, new Set(inUse()))) return void res.status(507).json({ error: 'На сервере кончилось место под картинки' });
    store.set(id, { body, type, used: Date.now() });
    res.json({ id: `own:${id}` });
  });

  app.use('/avatar', (err: { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const big = err?.type === 'entity.too.large';
    res.status(big ? 413 : 400).json({ error: big ? `Файл больше ${AVATAR_MAX_MB} МБ` : 'Картинка не загрузилась' });
  });

  app.get('/avatar/:id', (req, res) => {
    const pic = store.get(req.params.id);
    if (!pic) return void res.status(404).end();
    pic.used = Date.now();
    // содержимое чужое: браузер не должен принять его ни за что, кроме картинки
    res.set({ 'Content-Type': pic.type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(pic.body);
  });

  setInterval(() => {
    for (const [token, times] of uploads) if (Date.now() - times[times.length - 1] > 600_000) uploads.delete(token);
  }, 600_000).unref();
}
