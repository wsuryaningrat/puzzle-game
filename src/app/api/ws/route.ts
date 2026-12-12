import { upgradeWebSocket } from "@vercel/functions";
import { attachSocket } from "@/server/room";

export const maxDuration = 300;

export async function GET(req: Request) {
  const room = new URL(req.url).searchParams.get("room");
  return upgradeWebSocket((ws) => attachSocket(ws, room));
}
