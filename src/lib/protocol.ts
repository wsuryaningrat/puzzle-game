import type { PuzzleConfig } from "./puzzle";

export type Player = { id: string; name: string; color: string };

/** Piece update tuple: [pieceIndex, x, y, groupId] */
export type PieceTuple = [number, number, number, number];

export type ClientMsg =
  | { t: "join"; pid: string; name: string }
  | { t: "grab"; g: number }
  | { t: "move"; g: number; x: number; y: number }
  | { t: "drop"; g: number; p: PieceTuple[] }
  | { t: "ping" };

export type ServerMsg =
  | {
      t: "state";
      config: PuzzleConfig;
      pieces: [number, number, number][]; // [x, y, g] by piece index
      players: Player[];
      locks: Record<number, string>;
      you: Player;
    }
  | { t: "players"; players: Player[] }
  | { t: "grab"; g: number; pid: string }
  | { t: "grabFail"; g: number }
  | { t: "move"; g: number; x: number; y: number; pid: string }
  | { t: "drop"; g: number; p: PieceTuple[]; pid: string }
  | { t: "release"; g: number }
  | { t: "full" }
  | { t: "notFound" };
