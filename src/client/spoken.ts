import { useEffect, useState } from 'react';
import type { LogEntry } from '../shared/types';

const last = <T,>(list: T[], ok: (x: T) => boolean): T | undefined => [...list].reverse().find(ok);

/** Сколько реплика остаётся на экране, даже если уже есть следующая */
const holdFor = (e: LogEntry) => Math.min(6500, Math.max(4000, 1800 + e.text.length * 50));
/** Реплики одного события (выигрыш, бэд-бит, чьё-то банкротство) приходят разом */
const TOGETHER = 500;

/**
 * Реплики Поли-тян по одной: каждую успевают прочитать. Дальше идёт самое свежее событие,
 * а то, что случилось до него, пока висела прошлая реплика, уже не к месту и остаётся только в чате.
 * С people сюда попадают и сообщения игроков, они показываются сразу.
 */
export function useSpoken(log: LogEntry[], clockOffset: number, people = false): { entry: LogEntry; at: number } | null {
  const wanted = (e: LogEntry) => people || e.kind === 'dealer';
  const [shown, setShown] = useState<{ entry: LogEntry; at: number } | null>(() => {
    const entry = last(log, wanted);
    return entry ? { entry, at: entry.ts - clockOffset } : null;
  });
  useEffect(() => {
    const next = log.filter((e) => wanted(e) && e.id > (shown?.entry.id ?? 0));
    if (!next.length) return;
    const person = last(next, (e) => e.kind === 'chat');
    const wait = shown && !person ? shown.at + holdFor(shown.entry) - Date.now() : 0;
    const t = setTimeout(() => {
      const newest = next[next.length - 1];
      setShown({ entry: person ?? next.find((e) => newest.ts - e.ts < TOGETHER)!, at: Date.now() });
    }, Math.max(0, wait));
    return () => clearTimeout(t);
  }, [log, shown]);
  return shown;
}
