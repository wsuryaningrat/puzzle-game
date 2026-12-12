import { EventEmitter } from "node:events";
import { createClient } from "redis";
import type { PuzzleConfig, PieceState } from "@/lib/puzzle";
import type { PieceTuple, Player } from "@/lib/protocol";

const ROOM_TTL_S = 60 * 60 * 24 * 30; // rooms live 30 days after last activity
const PLAYER_STALE_MS = 60_000;
export const LOCK_MS = 30_000;

type PlayerRec = Player & { ts: number };

export interface Store {
  createRoom(id: string, config: PuzzleConfig, pieces: PieceState[]): Promise<void>;
  getConfig(id: string): Promise<PuzzleConfig | null>;
  getPieces(id: string, n: number): Promise<[number, number, number][]>;
  setPieces(id: string, p: PieceTuple[]): Promise<void>;
  tryLock(id: string, g: number, pid: string): Promise<boolean>;
  unlock(id: string, g: number, pid: string): Promise<void>;
  getLocks(id: string): Promise<Record<number, string>>;
  putPlayer(id: string, p: Player): Promise<void>;
  delPlayer(id: string, pid: string): Promise<void>;
  getPlayers(id: string): Promise<Player[]>;
  publish(id: string, payload: string): Promise<void>;
  subscribe(id: string, fn: (payload: string) => void): Promise<() => Promise<void>>;
  putUpload(key: string, data: Buffer, type: string): Promise<void>;
  getUpload(key: string): Promise<{ data: Buffer; type: string } | null>;
}

const k = {
  cfg: (id: string) => `room:${id}:cfg`,
  pcs: (id: string) => `room:${id}:pcs`,
  locks: (id: string) => `room:${id}:locks`,
  players: (id: string) => `room:${id}:players`,
  chan: (id: string) => `room:${id}:chan`,
};

function livePlayers(recs: PlayerRec[]): Player[] {
  const now = Date.now();
  return recs
    .filter((r) => now - r.ts < PLAYER_STALE_MS)
    .map(({ id, name, color }) => ({ id, name, color }));
}

// ---------------------------------------------------------------------------
// In-memory store: local development without Redis (single process only).
// ---------------------------------------------------------------------------
class MemoryStore implements Store {
  rooms = new Map<
    string,
    {
      cfg: PuzzleConfig;
      pcs: Map<number, [number, number, number]>;
      locks: Map<number, { pid: string; exp: number }>;
      players: Map<string, PlayerRec>;
    }
  >();
  bus = new EventEmitter();
  uploads = new Map<string, { data: Buffer; type: string }>();

  constructor() {
    this.bus.setMaxListeners(1000);
  }
  async createRoom(id: string, cfg: PuzzleConfig, pieces: PieceState[]) {
    const pcs = new Map<number, [number, number, number]>();
    pieces.forEach((p, i) => pcs.set(i, [p.x, p.y, p.g]));
    this.rooms.set(id, { cfg, pcs, locks: new Map(), players: new Map() });
  }
  async getConfig(id: string) {
    return this.rooms.get(id)?.cfg ?? null;
  }
  async getPieces(id: string, n: number) {
    const r = this.rooms.get(id);
    return Array.from({ length: n }, (_, i) => r?.pcs.get(i) ?? [0, 0, i]) as [number, number, number][];
  }
  async setPieces(id: string, p: PieceTuple[]) {
    const r = this.rooms.get(id);
    if (!r) return;
    for (const [i, x, y, g] of p) r.pcs.set(i, [x, y, g]);
  }
  async tryLock(id: string, g: number, pid: string) {
    const r = this.rooms.get(id);
    if (!r) return false;
    const cur = r.locks.get(g);
    if (cur && cur.pid !== pid && cur.exp > Date.now()) return false;
    r.locks.set(g, { pid, exp: Date.now() + LOCK_MS });
    return true;
  }
  async unlock(id: string, g: number, pid: string) {
    const r = this.rooms.get(id);
    if (r?.locks.get(g)?.pid === pid) r.locks.delete(g);
  }
  async getLocks(id: string) {
    const out: Record<number, string> = {};
    const now = Date.now();
    for (const [g, l] of this.rooms.get(id)?.locks ?? []) if (l.exp > now) out[g] = l.pid;
    return out;
  }
  async putPlayer(id: string, p: Player) {
    this.rooms.get(id)?.players.set(p.id, { ...p, ts: Date.now() });
  }
  async delPlayer(id: string, pid: string) {
    this.rooms.get(id)?.players.delete(pid);
  }
  async getPlayers(id: string) {
    return livePlayers([...(this.rooms.get(id)?.players.values() ?? [])]);
  }
  async publish(id: string, payload: string) {
    this.bus.emit(k.chan(id), payload);
  }
  async subscribe(id: string, fn: (payload: string) => void) {
    this.bus.on(k.chan(id), fn);
    return async () => {
      this.bus.off(k.chan(id), fn);
    };
  }
  async putUpload(key: string, data: Buffer, type: string) {
    this.uploads.set(key, { data, type });
  }
  async getUpload(key: string) {
    return this.uploads.get(key) ?? null;
  }
}

// ---------------------------------------------------------------------------
// Redis store: production. State and pub/sub are shared by every function
// instance, so players connected to different instances see each other.
// ---------------------------------------------------------------------------
const LOCK_LUA = `
local v = redis.call('HGET', KEYS[1], ARGV[1])
if v then
  local sep = string.find(v, '|')
  local owner = string.sub(v, 1, sep - 1)
  local exp = tonumber(string.sub(v, sep + 1))
  if owner ~= ARGV[2] and exp > tonumber(ARGV[3]) then return 0 end
end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2] .. '|' .. ARGV[4])
return 1`;

const UNLOCK_LUA = `
local v = redis.call('HGET', KEYS[1], ARGV[1])
if v and string.sub(v, 1, string.len(ARGV[2]) + 1) == ARGV[2] .. '|' then
  redis.call('HDEL', KEYS[1], ARGV[1])
end
return 1`;

type RedisClient = ReturnType<typeof createClient>;

class RedisStore implements Store {
  private pub: Promise<RedisClient>;
  private sub: Promise<RedisClient>;
  private handlers = new Map<string, Set<(payload: string) => void>>();

  constructor(url: string) {
    const make = () => {
      const c = createClient({ url });
      c.on("error", (e) => console.error("[redis]", e?.message ?? e));
      return c.connect() as Promise<RedisClient>;
    };
    this.pub = make();
    this.sub = make();
  }
  private async touch(c: RedisClient, id: string) {
    await Promise.all(
      [k.cfg(id), k.pcs(id), k.locks(id), k.players(id)].map((key) => c.expire(key, ROOM_TTL_S)),
    );
  }
  async createRoom(id: string, cfg: PuzzleConfig, pieces: PieceState[]) {
    const c = await this.pub;
    const fields: Record<string, string> = {};
    pieces.forEach((p, i) => (fields[i] = `${p.x},${p.y},${p.g}`));
    await c.set(k.cfg(id), JSON.stringify(cfg), { EX: ROOM_TTL_S });
    await c.hSet(k.pcs(id), fields);
    await c.expire(k.pcs(id), ROOM_TTL_S);
  }
  async getConfig(id: string) {
    const raw = await (await this.pub).get(k.cfg(id));
    return raw ? (JSON.parse(raw) as PuzzleConfig) : null;
  }
  async getPieces(id: string, n: number) {
    const all = await (await this.pub).hGetAll(k.pcs(id));
    return Array.from({ length: n }, (_, i) => {
      const v = all[i];
      if (!v) return [0, 0, i];
      const [x, y, g] = v.split(",").map(Number);
      return [x, y, g];
    }) as [number, number, number][];
  }
  async setPieces(id: string, p: PieceTuple[]) {
    if (!p.length) return;
    const c = await this.pub;
    const fields: Record<string, string> = {};
    for (const [i, x, y, g] of p) fields[i] = `${Math.round(x)},${Math.round(y)},${g}`;
    await c.hSet(k.pcs(id), fields);
    await this.touch(c, id);
  }
  async tryLock(id: string, g: number, pid: string) {
    const now = Date.now();
    const res = await (await this.pub).eval(LOCK_LUA, {
      keys: [k.locks(id)],
      arguments: [String(g), pid, String(now), String(now + LOCK_MS)],
    });
    return Number(res) === 1;
  }
  async unlock(id: string, g: number, pid: string) {
    await (await this.pub).eval(UNLOCK_LUA, { keys: [k.locks(id)], arguments: [String(g), pid] });
  }
  async getLocks(id: string) {
    const all = await (await this.pub).hGetAll(k.locks(id));
    const now = Date.now();
    const out: Record<number, string> = {};
    for (const [g, v] of Object.entries(all)) {
      const [pid, exp] = v.split("|");
      if (Number(exp) > now) out[Number(g)] = pid;
    }
    return out;
  }
  async putPlayer(id: string, p: Player) {
    const c = await this.pub;
    await c.hSet(k.players(id), p.id, JSON.stringify({ ...p, ts: Date.now() }));
    await c.expire(k.players(id), ROOM_TTL_S);
  }
  async delPlayer(id: string, pid: string) {
    await (await this.pub).hDel(k.players(id), pid);
  }
  async getPlayers(id: string) {
    const all = await (await this.pub).hGetAll(k.players(id));
    return livePlayers(Object.values(all).map((v) => JSON.parse(v) as PlayerRec));
  }
  async publish(id: string, payload: string) {
    await (await this.pub).publish(k.chan(id), payload);
  }
  async subscribe(id: string, fn: (payload: string) => void) {
    const chan = k.chan(id);
    let set = this.handlers.get(chan);
    if (!set) {
      set = new Set();
      this.handlers.set(chan, set);
      const s = set;
      await (await this.sub).subscribe(chan, (msg) => s.forEach((h) => h(msg)));
    }
    set.add(fn);
    return async () => {
      const cur = this.handlers.get(chan);
      if (!cur) return;
      cur.delete(fn);
      if (cur.size === 0) {
        this.handlers.delete(chan);
        await (await this.sub).unsubscribe(chan);
      }
    };
  }
  async putUpload(key: string, data: Buffer, type: string) {
    const c = await this.pub;
    await c.set(`upload:${key}`, data.toString("base64"), { EX: ROOM_TTL_S });
    await c.set(`upload:${key}:type`, type, { EX: ROOM_TTL_S });
  }
  async getUpload(key: string) {
    const c = await this.pub;
    const [b64, type] = await Promise.all([c.get(`upload:${key}`), c.get(`upload:${key}:type`)]);
    return b64 && type ? { data: Buffer.from(b64, "base64"), type } : null;
  }
}

const g = globalThis as unknown as { __puzzleStore?: Store };

export function getStore(): Store {
  if (!g.__puzzleStore) {
    const url = process.env.REDIS_URL || process.env.KV_URL;
    g.__puzzleStore = url ? new RedisStore(url) : new MemoryStore();
    if (!url) console.warn("[store] REDIS_URL not set, using in-memory store (dev only)");
  }
  return g.__puzzleStore;
}
