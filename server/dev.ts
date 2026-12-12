// Local dev server: Next.js plus a WebSocket endpoint at /api/ws.
// On Vercel, src/app/api/ws/route.ts handles the same path instead.
import { createServer, type IncomingMessage } from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { attachSocket } from "../src/server/room";

const port = parseInt(process.env.PORT || "3000", 10);
const dev = process.env.NODE_ENV !== "production";

const isGameSocket = (req: IncomingMessage) => (req.url ?? "").startsWith("/api/ws");

const server = createServer((req, res) => handle(req, res));
// Next attaches its own "upgrade" listener (for hot reload). Keep it away from /api/ws.
const on = server.on.bind(server);
server.on = ((event: string, fn: (...args: unknown[]) => void) =>
  event === "upgrade"
    ? on(event, (req: IncomingMessage, ...rest: unknown[]) => (isGameSocket(req) ? undefined : fn(req, ...rest)))
    : on(event, fn)) as typeof server.on;

const app = next({ dev, httpServer: server, port });
const handle = app.getRequestHandler();
const wss = new WebSocketServer({ noServer: true });

on("upgrade", (req, socket, head) => {
  if (!isGameSocket(req)) return;
  const url = new URL(req.url ?? "/", "http://localhost");
  wss.handleUpgrade(req, socket, head, (ws) => attachSocket(ws, url.searchParams.get("room")));
});

app.prepare().then(() => {
  server.listen(port, () => console.log(`> Ready on http://localhost:${port}`));
});
