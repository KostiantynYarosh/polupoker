import { io } from 'socket.io-client';
import type { Ack } from '../shared/types';

function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function getToken(): string {
  try {
    let t = localStorage.getItem('pp-token');
    if (!t) {
      t = randomToken();
      localStorage.setItem('pp-token', t);
    }
    return t;
  } catch {
    return randomToken();
  }
}

export const token = getToken();

// Подключаемся из App, когда все подписки уже стоят: иначе можно пропустить connect и первый state.
export const socket = io({ auth: { token }, autoConnect: false });

export function emit(event: string, data?: unknown): Promise<Ack> {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, data, (err: unknown, res: Ack) => {
      resolve(err ? { ok: false, error: 'Сервер не отвечает' } : res);
    });
  });
}

/** emit + показать ошибку тостом */
export async function act(event: string, data?: unknown): Promise<boolean> {
  const res = await emit(event, data);
  if (!res.ok) toast(res.error);
  return res.ok;
}

export function toast(text: string) {
  window.dispatchEvent(new CustomEvent('pp-toast', { detail: text }));
}

export function load(key: string, def = ''): string {
  try { return localStorage.getItem(key) ?? def; } catch { return def; }
}
export function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* приватный режим */ }
}
