import type { WebSocket } from "ws";
import { MAX_PLAYERS, PLAYER_COLORS } from "@/lib/puzzle";
import type { ClientMsg, Player, ServerMsg } from "@/lib/protocol";
import { getStore, LOCK_MS } from "./store";

type Envelope = { from: string; msg: ServerMsg };

let socketSeq = 0;

/** Wire one WebSocket connection into a room. Works on Vercel and in local dev. */
export function attachSocket(ws: WebSocket, roomId: string | null) {
  const store = getStore();
  const sid = `${process.pid}-${Date.now()}-${socketSeq++}`;
  let me: Player | null = null;
  let unsubscribe: (() => Promise<void>) | null = null;
  const held = new Map<number, number>(); // group -> last lock refresh time
  let closed = false;

  const send = (m: ServerMsg) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
  };
  const broadcast = (m: ServerMsg) => store.publish(roomId!, JSON.stringify({ from: sid, msg: m } satisfies Envelope));
  const broadcastPlayers = async () => broadcast({ t: "players", players: await store.getPlayers(roomId!) });

  if (!roomId || !/^[a-zA-Z0-9_-]{4,32}$/.test(roomId)) {
    send({ t: "notFound" });
    ws.close();
    return;
  }

  const queue: ClientMsg[] = [];
  let busy = false;
  const pump = async () => {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) await handle(queue.shift()!);
    } catch (e) {
      console.error("[room]", e);
    } finally {
      busy = false;
    }
  };

  async function handle(m: ClientMsg) {
    if (m.t === "join") {
      const config = await store.getConfig(roomId!);
      if (!config) {
        send({ t: "notFound" });
        ws.close();
        return;
      }
      const players = await store.getPlayers(roomId!);
      const existing = players.find((p) => p.id === m.pid);
      if (!existing && players.length >= MAX_PLAYERS) {
        send({ t: "full" });
        ws.close();
        return;
      }
      const used = new Set(players.filter((p) => p.id !== m.pid).map((p) => p.color));
      const color = existing?.color ?? PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
      me = { id: String(m.pid).slice(0, 40), name: String(m.name || "Pemain").slice(0, 24), color };
      await store.putPlayer(roomId!, me);
      if (!unsubscribe) {
        unsubscribe = await store.subscribe(roomId!, (raw) => {
          const env = JSON.parse(raw) as Envelope;
          if (env.from !== sid) send(env.msg);
        });
      }
      const n = config.cols * config.rows;
      const [pieces, locks, all] = await Promise.all([
        store.getPieces(roomId!, n),
        store.getLocks(roomId!),
        store.getPlayers(roomId!),
      ]);
      send({ t: "state", config, pieces, players: all, locks, you: me });
      await broadcastPlayers();
      return;
    }
    if (!me) return;
    switch (m.t) {
      case "ping":
        await store.putPlayer(roomId!, me);
        return;
      case "grab": {
        const ok = await store.tryLock(roomId!, m.g, me.id);
        if (!ok) return send({ t: "grabFail", g: m.g });
        held.set(m.g, Date.now());
        await broadcast({ t: "grab", g: m.g, pid: me.id });
        return;
      }
      case "move": {
        const last = held.get(m.g);
        if (last === undefined) return;
        await broadcast({ t: "move", g: m.g, x: m.x, y: m.y, pid: me.id });
        if (Date.now() - last > LOCK_MS / 3) {
          held.set(m.g, Date.now());
          await store.tryLock(roomId!, m.g, me.id);
        }
        return;
      }
      case "drop": {
        const p = (Array.isArray(m.p) ? m.p : []).slice(0, 2000);
        await store.setPieces(roomId!, p);
        held.delete(m.g);
        await store.unlock(roomId!, m.g, me.id);
        await broadcast({ t: "drop", g: m.g, p, pid: me.id });
        return;
      }
    }
  }

  ws.on("message", (data) => {
    if (closed) return;
    try {
      queue.push(JSON.parse(String(data)) as ClientMsg);
      void pump();
    } catch {
      /* ignore malformed */
    }
  });

  ws.on("close", async () => {
    closed = true;
    try {
      if (me) {
        for (const g of held.keys()) {
          await store.unlock(roomId, g, me.id);
          await broadcast({ t: "release", g });
        }
        await store.delPlayer(roomId, me.id);
        await broadcastPlayers();
      }
    } catch (e) {
      console.error("[room] close", e);
    } finally {
      await unsubscribe?.();
    }
  });
}
