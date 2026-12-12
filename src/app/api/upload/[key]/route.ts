import { getStore } from "@/server/store";

export async function GET(_req: Request, ctx: RouteContext<"/api/upload/[key]">) {
  const { key } = await ctx.params;
  const file = await getStore().getUpload(key);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: { "content-type": file.type, "cache-control": "public, max-age=31536000, immutable" },
  });
}
