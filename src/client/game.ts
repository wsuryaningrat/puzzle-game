import {
  isComplete,
  moveGroup,
  snapAll,
  tracePiece,
  pieceCol,
  pieceRow,
  type PieceState,
  type PuzzleConfig,
} from "@/lib/puzzle";
import type { ClientMsg, PieceTuple, Player, ServerMsg } from "@/lib/protocol";
import { play } from "./audio";

export type Status = "connecting" | "loading" | "playing" | "reconnecting" | "full" | "notFound";

export type UiState = {
  status: Status;
  players: Player[];
  me: Player | null;
  config: PuzzleConfig | null;
  complete: boolean;
  placed: number; // pieces that are connected to at least one neighbour
  total: number;
};

type Drag = {
  g: number;
  pointerId: number;
  lastX: number;
  lastY: number;
  start: Map<number, [number, number]>;
};

const MOVE_INTERVAL_MS = 45;
const FLASH_MS = 650;

type Flash = { g: number; t0: number; color: string };

export class Game {
  private ctx: CanvasRenderingContext2D;
  private hit: CanvasRenderingContext2D;
  private cfg: PuzzleConfig | null = null;
  private pieces: PieceState[] = [];
  private bitmaps: HTMLCanvasElement[] = [];
  private paths: Path2D[] = [];
  private pad = 0;
  private z: number[] = [];
  private cam = { x: 0, y: 0, s: 1 };
  private dpr = 1;
  private locks = new Map<number, string>();
  private players: Player[] = [];
  private me: Player | null = null;
  private drag: Drag | null = null;
  private pan: { pointerId: number; x: number; y: number } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; cx: number; cy: number } | null = null;
  private ws: WebSocket | null = null;
  private retry = 0;
  private lastMoveSent = 0;
  private pendingMove = false;
  private dirty = true;
  private raf = 0;
  private destroyed = false;
  private fatal = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private status: Status = "connecting";
  private complete = false;
  private fitted = false;
  private ro: ResizeObserver;
  private flashes: Flash[] = [];
  private wasComplete = false;
  /** Called when pieces join. mine = this player did it. */
  onSnap: ((mine: boolean) => void) | null = null;
  /** Called once when the puzzle turns complete while this player is in the room. */
  onComplete: (() => void) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private roomId: string,
    private pid: string,
    private name: string,
    private onUi: (s: UiState) => void,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.hit = document.createElement("canvas").getContext("2d")!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.bindInput();
    this.connect();
    const loop = () => {
      if (this.destroyed) return;
      if (this.dirty || this.flashes.length) this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close();
  }

  // ---------------------------------------------------------------- network
  private connect() {
    if (this.destroyed || this.fatal) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/api/ws?room=${encodeURIComponent(this.roomId)}`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.send({ t: "join", pid: this.pid, name: this.name });
    };
    ws.onmessage = (e) => this.onMessage(JSON.parse(e.data) as ServerMsg);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      if (this.drag) this.cancelDrag(false);
      if (this.destroyed || this.fatal) return;
      this.setStatus("reconnecting");
      // Vercel closes long-lived sockets at the function's max duration; just reconnect.
      const delay = Math.min(500 * 2 ** this.retry++, 10_000);
      setTimeout(() => this.connect(), delay);
    };
  }

  private send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private setStatus(s: Status) {
    this.status = s;
    this.emitUi();
  }

  snapshot() {
    return { config: this.cfg, total: this.pieces.length, players: this.players };
  }

  private emitUi() {
    let placed = 0;
    if (this.cfg) {
      const sizes = new Map<number, number>();
      for (const p of this.pieces) sizes.set(p.g, (sizes.get(p.g) ?? 0) + 1);
      for (const p of this.pieces) if ((sizes.get(p.g) ?? 0) > 1) placed++;
    }
    this.onUi({
      status: this.status,
      players: this.players,
      me: this.me,
      config: this.cfg,
      complete: this.complete,
      placed,
      total: this.pieces.length,
    });
  }

  private onMessage(m: ServerMsg) {
    switch (m.t) {
      case "state": {
        this.me = m.you;
        this.players = m.players;
        this.locks = new Map(Object.entries(m.locks).map(([g, p]) => [Number(g), p]));
        const sameImage = this.cfg && this.cfg.seed === m.config.seed && this.bitmaps.length > 0;
        this.cfg = m.config;
        this.pieces = m.pieces.map(([x, y, g]) => ({ x, y, g }));
        if (this.z.length !== this.pieces.length) this.z = this.pieces.map((_, i) => i);
        this.complete = isComplete(this.pieces);
        this.wasComplete = this.complete;
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => this.send({ t: "ping" }), 20_000);
        if (sameImage) {
          this.setStatus("playing");
          this.dirty = true;
        } else {
          this.setStatus("loading");
          void this.buildPieces();
        }
        return;
      }
      case "players": {
        const before = new Set(this.players.map((p) => p.id));
        const after = new Set(m.players.map((p) => p.id));
        if (m.players.some((p) => !before.has(p.id))) play("join");
        else if (this.players.some((p) => !after.has(p.id))) play("leave");
        this.players = m.players;
        this.emitUi();
        this.dirty = true;
        return;
      }
      case "grab":
        this.locks.set(m.g, m.pid);
        this.raise(m.g);
        this.dirty = true;
        return;
      case "grabFail":
        if (this.drag?.g === m.g) {
          this.cancelDrag(true);
          play("error");
        }
        return;
      case "release":
        this.locks.delete(m.g);
        this.dirty = true;
        return;
      case "move": {
        if (this.drag?.g === m.g) return;
        const anchor = this.pieces[m.g];
        if (!anchor || anchor.g !== m.g) return;
        moveGroup(this.pieces, m.g, m.x - anchor.x, m.y - anchor.y);
        this.dirty = true;
        return;
      }
      case "drop": {
        this.locks.delete(m.g);
        let hitsMine = false;
        let merged = -1;
        for (const [i, x, y, g] of m.p) {
          const p = this.pieces[i];
          if (!p) continue;
          if (p.g !== g) merged = g;
          if (this.drag && p.g === this.drag.g && g !== this.drag.g) hitsMine = true;
          p.x = x;
          p.y = y;
          p.g = g;
        }
        if (hitsMine && this.drag) this.cancelDrag(false, true);
        if (merged >= 0) {
          this.raise(merged);
          this.flash(merged, this.colorOf(m.pid));
          this.onSnap?.(false);
          play("snapOther");
        }
        this.checkComplete();
        this.emitUi();
        this.dirty = true;
        return;
      }
      case "full":
      case "notFound":
        this.fatal = true;
        this.setStatus(m.t);
        return;
    }
  }

  // ---------------------------------------------------------------- pieces
  private async buildPieces() {
    const cfg = this.cfg!;
    const img = new Image();
    img.decoding = "async";
    img.src = cfg.imageUrl;
    try {
      await img.decode();
    } catch {
      await new Promise((r) => (img.onload = r));
    }
    if (this.cfg !== cfg) return;
    const W = cfg.cols * cfg.pw;
    const H = cfg.rows * cfg.ph;
    const k = img.naturalWidth / W; // image px per board unit
    const res = Math.max(0.6, Math.min(2, k));
    this.pad = Math.ceil(Math.min(cfg.pw, cfg.ph) * 0.34) + 2;
    const pad = this.pad;
    const n = cfg.cols * cfg.rows;
    this.paths = [];
    this.bitmaps = [];
    for (let i = 0; i < n; i++) {
      const path = new Path2D();
      tracePiece(cfg, i, path);
      this.paths.push(path);
      const c = pieceCol(cfg, i);
      const r = pieceRow(cfg, i);
      const bm = document.createElement("canvas");
      bm.width = Math.ceil((cfg.pw + 2 * pad) * res);
      bm.height = Math.ceil((cfg.ph + 2 * pad) * res);
      const g = bm.getContext("2d")!;
      g.scale(res, res);
      g.translate(pad, pad);
      g.save();
      g.clip(path);
      const bx0 = Math.max(0, c * cfg.pw - pad);
      const by0 = Math.max(0, r * cfg.ph - pad);
      const bx1 = Math.min(W, (c + 1) * cfg.pw + pad);
      const by1 = Math.min(H, (r + 1) * cfg.ph + pad);
      g.drawImage(
        img,
        bx0 * k,
        by0 * k,
        (bx1 - bx0) * k,
        (by1 - by0) * k,
        bx0 - c * cfg.pw,
        by0 - r * cfg.ph,
        bx1 - bx0,
        by1 - by0,
      );
      // Soft bevel so pieces read as pieces.
      g.lineWidth = 3;
      g.strokeStyle = "rgba(255,255,255,0.28)";
      g.translate(1, 1);
      g.stroke(path);
      g.translate(-2, -2);
      g.strokeStyle = "rgba(0,0,0,0.28)";
      g.stroke(path);
      g.restore();
      g.lineWidth = 1;
      g.strokeStyle = "rgba(0,0,0,0.45)";
      g.stroke(path);
      this.bitmaps.push(bm);
      if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); // keep UI responsive
      if (this.cfg !== cfg) return;
    }
    if (!this.fitted) {
      this.fit();
      this.fitted = true;
    }
    this.setStatus("playing");
    this.dirty = true;
  }

  // ---------------------------------------------------------------- view
  private resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.canvas.width = Math.max(1, Math.round(w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(h * this.dpr));
    this.dirty = true;
  }

  fit() {
    if (!this.cfg) return;
    const cfg = this.cfg;
    let minX = 0;
    let minY = 0;
    let maxX = cfg.cols * cfg.pw;
    let maxY = cfg.rows * cfg.ph;
    for (const p of this.pieces) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + cfg.pw);
      maxY = Math.max(maxY, p.y + cfg.ph);
    }
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const margin = 40;
    const s = Math.min((w - margin * 2) / (maxX - minX), (h - margin * 2 - 60) / (maxY - minY));
    this.cam.s = Math.max(0.05, Math.min(4, s));
    this.cam.x = (minX + maxX) / 2 - w / 2 / this.cam.s;
    this.cam.y = (minY + maxY) / 2 - (h + 20) / 2 / this.cam.s;
    this.dirty = true;
  }

  zoomBy(f: number, sx = this.canvas.clientWidth / 2, sy = this.canvas.clientHeight / 2) {
    const before = this.toWorld(sx, sy);
    this.cam.s = Math.max(0.05, Math.min(6, this.cam.s * f));
    this.cam.x = before.x - sx / this.cam.s;
    this.cam.y = before.y - sy / this.cam.s;
    this.dirty = true;
  }

  private toWorld(sx: number, sy: number) {
    return { x: this.cam.x + sx / this.cam.s, y: this.cam.y + sy / this.cam.s };
  }

  private colorOf(pid: string) {
    return this.players.find((p) => p.id === pid)?.color ?? "#999";
  }

  private draw() {
    this.dirty = false;
    const { ctx, cam, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.cfg || this.bitmaps.length !== this.pieces.length) return;
    const cfg = this.cfg;
    ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, -cam.x * cam.s * dpr, -cam.y * cam.s * dpr);

    // Target frame
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 2 / cam.s;
    ctx.fillRect(0, 0, cfg.cols * cfg.pw, cfg.rows * cfg.ph);
    ctx.strokeRect(0, 0, cfg.cols * cfg.pw, cfg.rows * cfg.ph);

    const pad = this.pad;
    const bw = cfg.pw + 2 * pad;
    const bh = cfg.ph + 2 * pad;
    const view = {
      x0: cam.x - bw,
      y0: cam.y - bh,
      x1: cam.x + this.canvas.clientWidth / cam.s + bw,
      y1: cam.y + this.canvas.clientHeight / cam.s + bh,
    };
    const dragG = this.drag?.g;
    for (const i of this.z) {
      const p = this.pieces[i];
      if (p.x < view.x0 || p.y < view.y0 || p.x > view.x1 || p.y > view.y1) continue;
      if (p.g === dragG) {
        ctx.shadowColor = "rgba(0,0,0,0.45)";
        ctx.shadowBlur = 12 * cam.s * dpr;
        ctx.shadowOffsetY = 4 * cam.s * dpr;
      }
      ctx.drawImage(this.bitmaps[i], p.x - pad, p.y - pad, bw, bh);
      if (p.g === dragG) {
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      }
      const holder = this.locks.get(p.g);
      if (holder && holder !== this.me?.id) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.strokeStyle = this.colorOf(holder);
        ctx.lineWidth = Math.max(3, 3 / cam.s);
        ctx.stroke(this.paths[i]);
        ctx.restore();
      }
    }

    // Glow on pieces that just joined.
    const now = performance.now();
    this.flashes = this.flashes.filter((f) => now - f.t0 < FLASH_MS);
    for (const f of this.flashes) {
      const t = (now - f.t0) / FLASH_MS;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = (4 + 10 * t) / Math.max(cam.s, 0.3);
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 18 * dpr;
      for (let i = 0; i < this.pieces.length; i++) {
        const p = this.pieces[i];
        if (p.g !== f.g) continue;
        ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, (p.x - cam.x) * cam.s * dpr, (p.y - cam.y) * cam.s * dpr);
        ctx.stroke(this.paths[i]);
      }
      ctx.restore();
    }
  }

  private flash(g: number, color: string) {
    this.flashes.push({ g, t0: performance.now(), color });
  }

  private checkComplete() {
    this.complete = isComplete(this.pieces);
    if (this.complete && !this.wasComplete) {
      this.wasComplete = true;
      this.flash(this.pieces[0].g, "#ffffff");
      setTimeout(() => play("complete"), 250);
      this.onComplete?.();
    }
  }

  /** Move a group's pieces to the top of the draw order. */
  private raise(g: number) {
    const top: number[] = [];
    const rest: number[] = [];
    for (const i of this.z) (this.pieces[i]?.g === g ? top : rest).push(i);
    this.z = rest.concat(top);
  }

  // ---------------------------------------------------------------- input
  private pick(wx: number, wy: number): number | null {
    if (!this.cfg) return null;
    const pad = this.pad;
    for (let k = this.z.length - 1; k >= 0; k--) {
      const i = this.z[k];
      const p = this.pieces[i];
      const lx = wx - p.x;
      const ly = wy - p.y;
      if (lx < -pad || ly < -pad || lx > this.cfg.pw + pad || ly > this.cfg.ph + pad) continue;
      if (this.hit.isPointInPath(this.paths[i], lx, ly)) return i;
    }
    return null;
  }

  private local(e: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private bindInput() {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      if (this.status !== "playing") return;
      c.setPointerCapture(e.pointerId);
      const pt = this.local(e);
      this.pointers.set(e.pointerId, pt);
      if (this.pointers.size === 2) {
        if (this.drag) this.finishDrag();
        this.pan = null;
        this.pinch = this.pinchInfo();
        return;
      }
      if (this.pointers.size > 2) return;
      const w = this.toWorld(pt.x, pt.y);
      const i = this.pick(w.x, w.y);
      const g = i === null ? null : this.pieces[i].g;
      const holder = g === null ? undefined : this.locks.get(g);
      if (g !== null && (!holder || holder === this.me?.id)) {
        const start = new Map<number, [number, number]>();
        this.pieces.forEach((p, idx) => p.g === g && start.set(idx, [p.x, p.y]));
        this.drag = { g, pointerId: e.pointerId, lastX: w.x, lastY: w.y, start };
        this.locks.set(g, this.me?.id ?? "");
        this.raise(g);
        this.send({ t: "grab", g });
        play("pickup");
      } else {
        this.pan = { pointerId: e.pointerId, x: pt.x, y: pt.y };
      }
      this.dirty = true;
    });

    c.addEventListener("pointermove", (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const pt = this.local(e);
      this.pointers.set(e.pointerId, pt);
      if (this.pinch && this.pointers.size >= 2) {
        const now = this.pinchInfo();
        this.zoomBy(now.d / this.pinch.d, now.cx, now.cy);
        this.cam.x -= (now.cx - this.pinch.cx) / this.cam.s;
        this.cam.y -= (now.cy - this.pinch.cy) / this.cam.s;
        this.pinch = now;
        return;
      }
      if (this.drag && this.drag.pointerId === e.pointerId) {
        const w = this.toWorld(pt.x, pt.y);
        moveGroup(this.pieces, this.drag.g, w.x - this.drag.lastX, w.y - this.drag.lastY);
        this.drag.lastX = w.x;
        this.drag.lastY = w.y;
        this.queueMove();
        this.dirty = true;
      } else if (this.pan && this.pan.pointerId === e.pointerId) {
        this.cam.x -= (pt.x - this.pan.x) / this.cam.s;
        this.cam.y -= (pt.y - this.pan.y) / this.cam.s;
        this.pan.x = pt.x;
        this.pan.y = pt.y;
        this.dirty = true;
      }
    });

    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.drag?.pointerId === e.pointerId) this.finishDrag();
      if (this.pan?.pointerId === e.pointerId) this.pan = null;
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);

    c.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const pt = this.local(e);
        if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), pt.x, pt.y);
        } else {
          this.cam.x += e.deltaX / this.cam.s;
          this.dirty = true;
        }
      },
      { passive: false },
    );
  }

  private pinchInfo() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  private queueMove() {
    if (this.pendingMove) return;
    const wait = Math.max(0, MOVE_INTERVAL_MS - (performance.now() - this.lastMoveSent));
    this.pendingMove = true;
    setTimeout(() => {
      this.pendingMove = false;
      if (!this.drag) return;
      this.lastMoveSent = performance.now();
      const a = this.pieces[this.drag.g];
      this.send({ t: "move", g: this.drag.g, x: Math.round(a.x), y: Math.round(a.y) });
    }, wait);
  }

  private finishDrag() {
    const d = this.drag;
    if (!d || !this.cfg) return;
    this.drag = null;
    const myId = this.me?.id;
    const res = snapAll(this.cfg, this.pieces, d.g, (gid) => {
      const h = this.locks.get(gid);
      return !!h && h !== myId;
    });
    this.locks.delete(d.g);
    const p: PieceTuple[] = [];
    this.pieces.forEach((pc, i) => {
      if (pc.g === res.g || d.start.has(i)) {
        pc.x = Math.round(pc.x);
        pc.y = Math.round(pc.y);
        p.push([i, pc.x, pc.y, pc.g]);
      }
    });
    if (res.merged) {
      this.raise(res.g);
      this.flash(res.g, this.me?.color ?? "#ffffff");
      navigator.vibrate?.(18);
      this.onSnap?.(true);
      play("snap");
    } else {
      play("drop");
    }
    this.send({ t: "drop", g: d.g, p });
    this.checkComplete();
    this.emitUi();
    this.dirty = true;
  }

  /** Abort a drag. revert: put pieces back. release: tell the server we let go. */
  private cancelDrag(revert: boolean, release = false) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (revert) {
      for (const [i, [x, y]] of d.start) {
        this.pieces[i].x = x;
        this.pieces[i].y = y;
      }
    }
    if (release) this.send({ t: "drop", g: d.g, p: [] });
    if (this.locks.get(d.g) === this.me?.id) this.locks.delete(d.g);
    this.dirty = true;
  }
}
