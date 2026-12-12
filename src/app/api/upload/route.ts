import { nanoid } from "nanoid";
import { put } from "@vercel/blob";
import { getStore } from "@/server/store";

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

// The browser resizes photos (max 2000px) before sending, so they stay small.
export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  if (!TYPES.includes(type)) return Response.json({ error: "Format gambar tidak didukung" }, { status: 415 });
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length > MAX_BYTES) return Response.json({ error: "Gambar terlalu besar" }, { status: 413 });
  const ext = type.split("/")[1];
  const key = `${nanoid(16)}.${ext}`;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`puzzles/${key}`, data, { access: "public", contentType: type });
    return Response.json({ url: blob.url });
  }
  // Fallback when Vercel Blob is not set up: keep the image in the room store.
  await getStore().putUpload(key, data, type);
  return Response.json({ url: `/api/upload/${key}` });
}
