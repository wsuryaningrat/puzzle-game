// Shared puzzle model, used by both the browser and the server.

export const PIECE_W = 100; // board units per piece column

export type PuzzleConfig = {
  imageUrl: string;
  imgW: number;
  imgH: number;
  cols: number;
  rows: number;
  pw: number; // piece width in board units
  ph: number; // piece height in board units
  seed: number;
  /** hEdges[r][c]: edge between row r and r+1 at column c. +1 = tab points down. */
  hEdges: number[][];
  /** vEdges[r][c]: edge between column c and c+1 at row r. +1 = tab points right. */
  vEdges: number[][];
  createdAt: number;
};

/** x, y = board position of the piece's nominal top-left corner; g = group id. */
export type PieceState = { x: number; y: number; g: number };

export const PIECE_OPTIONS = [12, 24, 48, 96, 150, 300, 500];
export const MAX_PLAYERS = 10;
export const PLAYER_COLORS = [
  "#ff4d8d",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#a855f7",
  "#06b6d4",
  "#ef4444",
  "#84cc16",
  "#f97316",
  "#14b8a6",
];

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gridFor(target: number, imgW: number, imgH: number) {
  const aspect = imgW / imgH;
  const cols = Math.max(2, Math.round(Math.sqrt(target * aspect)));
  const rows = Math.max(2, Math.round(target / cols));
  return { cols, rows };
}

export function createPuzzle(
  imageUrl: string,
  imgW: number,
  imgH: number,
  target: number,
  seed = Math.floor(Math.random() * 2 ** 31),
): { config: PuzzleConfig; pieces: PieceState[] } {
  const { cols, rows } = gridFor(target, imgW, imgH);
  const pw = PIECE_W;
  const ph = Math.round(((imgH / rows) / (imgW / cols)) * PIECE_W * 100) / 100;
  const rand = mulberry32(seed);
  const sign = () => (rand() < 0.5 ? -1 : 1);
  const hEdges: number[][] = [];
  for (let r = 0; r < rows - 1; r++) hEdges.push(Array.from({ length: cols }, sign));
  const vEdges: number[][] = [];
  for (let r = 0; r < rows; r++) vEdges.push(Array.from({ length: cols - 1 }, sign));

  const config: PuzzleConfig = {
    imageUrl,
    imgW,
    imgH,
    cols,
    rows,
    pw,
    ph,
    seed,
    hEdges,
    vEdges,
    createdAt: Date.now(),
  };
  return { config, pieces: scatter(config, rand) };
}

/** Lay pieces out randomly around (not on top of) the target frame. */
function scatter(cfg: PuzzleConfig, rand: () => number): PieceState[] {
  const W = cfg.cols * cfg.pw;
  const H = cfg.rows * cfg.ph;
  const n = cfg.cols * cfg.rows;
  const margin = Math.max(cfg.pw, cfg.ph) * 0.4;
  // Area grows with piece count so pieces don't pile up.
  const areaNeeded = n * cfg.pw * cfg.ph * 2.2 + W * H;
  const k = Math.sqrt(areaNeeded / (W * H));
  const minX = W / 2 - (W * k) / 2 - margin;
  const maxX = W / 2 + (W * k) / 2 - cfg.pw + margin;
  const minY = H / 2 - (H * k) / 2 - margin;
  const maxY = H / 2 + (H * k) / 2 - cfg.ph + margin;
  const order = Array.from({ length: n }, (_, i) => i).sort(() => rand() - 0.5);
  const out: PieceState[] = new Array(n);
  for (const i of order) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 50; tries++) {
      x = minX + rand() * (maxX - minX);
      y = minY + rand() * (maxY - minY);
      const insideFrame =
        x > -cfg.pw * 0.5 && x < W - cfg.pw * 0.5 && y > -cfg.ph * 0.5 && y < H - cfg.ph * 0.5;
      if (!insideFrame) break;
    }
    out[i] = { x: Math.round(x), y: Math.round(y), g: i };
  }
  return out;
}

export function pieceCol(cfg: PuzzleConfig, i: number) {
  return i % cfg.cols;
}
export function pieceRow(cfg: PuzzleConfig, i: number) {
  return Math.floor(i / cfg.cols);
}

export function neighbors(cfg: PuzzleConfig, i: number): number[] {
  const c = pieceCol(cfg, i);
  const r = pieceRow(cfg, i);
  const out: number[] = [];
  if (c > 0) out.push(i - 1);
  if (c < cfg.cols - 1) out.push(i + 1);
  if (r > 0) out.push(i - cfg.cols);
  if (r < cfg.rows - 1) out.push(i + cfg.cols);
  return out;
}

/** Tab signs for each side: +1 tab sticks out, -1 hole, 0 flat. */
export function pieceSides(cfg: PuzzleConfig, i: number) {
  const c = pieceCol(cfg, i);
  const r = pieceRow(cfg, i);
  return {
    top: r === 0 ? 0 : -cfg.hEdges[r - 1][c],
    right: c === cfg.cols - 1 ? 0 : cfg.vEdges[r][c],
    bottom: r === cfg.rows - 1 ? 0 : cfg.hEdges[r][c],
    left: c === 0 ? 0 : -cfg.vEdges[r][c - 1],
  };
}

export const TAB = 0.3; // tab depth as a fraction of the shorter piece side

// Symmetric classic tab outline, as (u along edge, v outward) control points.
const TAB_CURVE: [number, number][][] = [
  [[0.4, 0], [0.42, 0.05], [0.38, 0.12]],
  [[0.33, 0.22], [0.4, 0.3], [0.5, 0.3]],
  [[0.6, 0.3], [0.67, 0.22], [0.62, 0.12]],
  [[0.58, 0.05], [0.6, 0], [0.66, 0]],
];

type PathLike = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void;
  closePath(): void;
};

/** Traces the piece outline in local coordinates (origin = nominal top-left). */
export function tracePiece(cfg: PuzzleConfig, i: number, p: PathLike) {
  const { pw, ph } = cfg;
  const s = pieceSides(cfg, i);
  const depth = Math.min(pw, ph);
  const corners: [number, number][] = [
    [0, 0],
    [pw, 0],
    [pw, ph],
    [0, ph],
  ];
  const signs = [s.top, s.right, s.bottom, s.left];
  p.moveTo(0, 0);
  for (let k = 0; k < 4; k++) {
    const [ax, ay] = corners[k];
    const [bx, by] = corners[(k + 1) % 4];
    const L = Math.hypot(bx - ax, by - ay);
    const dx = (bx - ax) / L;
    const dy = (by - ay) / L;
    // Outward normal for a clockwise path in screen coords (y down).
    const nx = dy;
    const ny = -dx;
    const sg = signs[k];
    if (sg !== 0) {
      // Tab sized by the shorter side so neighbours on both axes match.
      const off = (L - depth) / 2;
      const pt = (u: number, v: number): [number, number] => [
        ax + dx * (off + u * depth) + nx * v * depth * sg * (TAB / 0.3),
        ay + dy * (off + u * depth) + ny * v * depth * sg * (TAB / 0.3),
      ];
      const start = pt(0.34, 0);
      p.lineTo(start[0], start[1]);
      for (const seg of TAB_CURVE) {
        const [c1, c2, e] = seg.map(([u, v]) => pt(u, v));
        p.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], e[0], e[1]);
      }
    }
    p.lineTo(bx, by);
  }
  p.closePath();
}

export type SnapResult = { dx: number; dy: number; target: number } | null;

/**
 * Find a neighbouring group that the group `g` should snap to.
 * `blocked(groupId)` returns true for groups held by someone else.
 */
export function findSnap(
  cfg: PuzzleConfig,
  pieces: PieceState[],
  g: number,
  blocked: (gid: number) => boolean,
  threshold = Math.min(cfg.pw, cfg.ph) * 0.22,
): SnapResult {
  let best: SnapResult = null;
  let bestD = threshold;
  for (let i = 0; i < pieces.length; i++) {
    if (pieces[i].g !== g) continue;
    for (const j of neighbors(cfg, i)) {
      const pj = pieces[j];
      if (pj.g === g || blocked(pj.g)) continue;
      const ex = pieces[i].x + (pieceCol(cfg, j) - pieceCol(cfg, i)) * cfg.pw;
      const ey = pieces[i].y + (pieceRow(cfg, j) - pieceRow(cfg, i)) * cfg.ph;
      const d = Math.hypot(pj.x - ex, pj.y - ey);
      if (d < bestD) {
        bestD = d;
        best = { dx: pj.x - ex, dy: pj.y - ey, target: pj.g };
      }
    }
  }
  return best;
}

/** Shift group g by (dx, dy). */
export function moveGroup(pieces: PieceState[], g: number, dx: number, dy: number) {
  for (const p of pieces) {
    if (p.g === g) {
      p.x += dx;
      p.y += dy;
    }
  }
}

/** Merge groups a and b. Returns the surviving id (the smaller one). */
export function mergeGroups(pieces: PieceState[], a: number, b: number) {
  const keep = Math.min(a, b);
  const drop = Math.max(a, b);
  for (const p of pieces) if (p.g === drop) p.g = keep;
  return keep;
}

/** Repeatedly snap group g to neighbours until nothing is close enough. */
export function snapAll(
  cfg: PuzzleConfig,
  pieces: PieceState[],
  g: number,
  blocked: (gid: number) => boolean,
): { g: number; merged: boolean } {
  let merged = false;
  for (let guard = 0; guard < 20; guard++) {
    const s = findSnap(cfg, pieces, g, blocked);
    if (!s) break;
    moveGroup(pieces, g, s.dx, s.dy);
    g = mergeGroups(pieces, g, s.target);
    merged = true;
  }
  return { g, merged };
}

export function isComplete(pieces: PieceState[]) {
  const g = pieces[0]?.g;
  return pieces.every((p) => p.g === g);
}
