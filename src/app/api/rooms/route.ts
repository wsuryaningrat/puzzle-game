import { customAlphabet } from "nanoid";
import { createPuzzle, PIECE_OPTIONS } from "@/lib/puzzle";
import { getStore } from "@/server/store";

const roomId = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 8);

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
  const id = roomId();
  const { config, pieces: state } = createPuzzle(imageUrl, imgW, imgH, pieces);
  await getStore().createRoom(id, config, state);
  return Response.json({ id });
}
