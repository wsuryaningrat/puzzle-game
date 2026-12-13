import { customAlphabet } from "nanoid";
import { createPuzzle, PIECE_OPTIONS } from "@/lib/puzzle";
import { getStore } from "@/server/store";

// Short, easy-to-type join codes (no 0/O, 1/I/L). 31^6 ≈ 887 million codes.
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const roomId = customAlphabet(CODE_ALPHABET, 6);

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    imageUrl?: string;
    imgW?: number;
    imgH?: number;
    pieces?: number;
  } | null;
  const imageUrl = String(body?.imageUrl ?? "");
  const imgW = Number(body?.imgW);
  const imgH = Number(body?.imgH);
  const pieces = Number(body?.pieces);
  const okUrl = imageUrl.startsWith("/") || imageUrl.startsWith("https://");
  if (!okUrl || !(imgW > 0) || !(imgH > 0) || !PIECE_OPTIONS.includes(pieces)) {
    return Response.json({ error: "Data tidak valid" }, { status: 400 });
  }
  const store = getStore();
  let id = roomId();
  for (let i = 0; i < 5 && (await store.getConfig(id)); i++) id = roomId();
  const { config, pieces: state } = createPuzzle(imageUrl, imgW, imgH, pieces);
  await store.createRoom(id, config, state);
  return Response.json({ id });
}
