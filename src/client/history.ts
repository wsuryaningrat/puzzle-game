export type Finished = {
  room: string;
  imageUrl: string;
  pieces: number;
  secs: number;
  players: string[];
  at: number;
};

const KEY = "puzzle:finished";
const MAX = 30;
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: Finished[] } = { raw: null, list: [] };

export function getFinished(): Finished[] {
  const raw = localStorage.getItem(KEY);
  if (raw !== cache.raw) {
    try {
      cache = { raw, list: raw ? (JSON.parse(raw) as Finished[]) : [] };
    } catch {
      cache = { raw, list: [] };
    }
  }
  return cache.list;
}

export function addFinished(f: Finished) {
  const list = [f, ...getFinished().filter((x) => x.room !== f.room)].slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}

export function clearFinished() {
  localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export function subscribeFinished(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY: Finished[] = [];
export const getFinishedServer = () => EMPTY;
