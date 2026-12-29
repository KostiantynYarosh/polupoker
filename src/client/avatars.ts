// Аватарки игроков берутся прямо из папки pfp в корне проекта: положил файл, пересобрал — появился в лобби.
import { BOT_CHARACTER, OWN_AVATAR } from '../shared/characters';
import botUrl from './bot.png';
import { ownId, ownUrl } from './own';

export interface AvatarChoice { id: string; label: string }
interface Focus { x: number; y: number; zoom: number }

const FILES = import.meta.glob<string>('/pfp/*.{jpg,jpeg,png,webp,gif,avif}', { eager: true, query: '?url', import: 'default' });

// Где на картинке лицо (в %) и насколько приблизить его на маленькой аватарке.
// Ключ — начало имени файла. Для остальных файлов берётся центр чуть выше середины.
const FOCUS: Record<string, Focus> = {
  '032a0f21': { x: 45, y: 40, zoom: 1.2 },
  '069f71cd': { x: 50, y: 45, zoom: 1.1 },
  '2703b856': { x: 62, y: 50, zoom: 1.2 },
  '5c00ad10': { x: 52, y: 38, zoom: 1.1 },
  '6aa43c27': { x: 48, y: 42, zoom: 1.2 },
  '914b7b3c': { x: 64, y: 40, zoom: 1.6 },
  'd84334aa': { x: 42, y: 62, zoom: 1.35 },
  'f8348b8f': { x: 48, y: 42, zoom: 1.1 },
};
const DEFAULT_FOCUS: Focus = { x: 50, y: 42, zoom: 1 };

// где у нарисованных лиц глаза, в долях картинки: левый x, y, правый x, y. Распознавание их не видит
const EYES: Record<string, [number, number, number, number]> = {
  '032a0f21': [0.34, 0.355, 0.585, 0.353],
  '069f71cd': [0.362, 0.396, 0.64, 0.355],
  '2703b856': [0.443, 0.517, 0.662, 0.453],
  '5c00ad10': [0.336, 0.385, 0.619, 0.398],
  '6aa43c27': [0.411, 0.46, 0.649, 0.466],
  '914b7b3c': [0.596, 0.436, 0.746, 0.477],
  'a81b310e': [0.274, 0.34, 0.809, 0.287],
  'bd54b0d6': [0.255, 0.298, 0.772, 0.266],
  'd84334aa': [0.326, 0.702, 0.519, 0.645],
  'f8348b8f': [0.332, 0.372, 0.636, 0.36],
};
const BOT_EYES: [number, number, number, number] = [0.411, 0.483, 0.555, 0.451];

const PICTURES = new Map<string, { url: string; focus: Focus }>(
  Object.entries(FILES).sort(([a], [b]) => a.localeCompare(b)).map(([path, url]) => {
    const file = path.slice(path.lastIndexOf('/') + 1);
    const focus = Object.entries(FOCUS).find(([k]) => file.startsWith(k))?.[1] ?? DEFAULT_FOCUS;
    return [`pfp:${file}`, { url, focus }];
  }),
);

const BOT = { url: botUrl, focus: { x: 52, y: 50, zoom: 1.2 } };

export const picture = (id: string) => PICTURES.get(id) ?? (OWN_AVATAR.test(id) ? { url: ownUrl(id), focus: DEFAULT_FOCUS } : BOT);
export const BOT_URL = botUrl;
/** null — картинка незнакомая (своя или новая в папке), глаза надо искать */
export const avatarEyes = (id: string) => (PICTURES.has(id) ? Object.entries(EYES).find(([k]) => id.startsWith(`pfp:${k}`))?.[1] ?? null : OWN_AVATAR.test(id) ? null : BOT_EYES);

/** Что можно выбрать в лобби. Пустая папка pfp — остаётся одна картинка бота. */
export const CHOICES: AvatarChoice[] = PICTURES.size
  ? [...PICTURES.keys()].map((id, i) => ({ id, label: `Аватарка ${i + 1}` }))
  : [{ id: BOT_CHARACTER, label: 'Аватарка 1' }];

export function initialChoice(saved: string): string {
  if (saved === ownId() || CHOICES.some((c) => c.id === saved)) return saved;
  return CHOICES[Math.floor(Math.random() * CHOICES.length)].id;
}
