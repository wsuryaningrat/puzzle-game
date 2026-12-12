import { Suspense } from "react";
import { RoomClient } from "./room-client";

export default function RoomPage({ params }: PageProps<"/r/[id]">) {
  return (
    <Suspense fallback={<div className="center">Memuat…</div>}>
      <RoomLoader params={params} />
    </Suspense>
  );
}

async function RoomLoader({ params }: { params: PageProps<"/r/[id]">["params"] }) {
  const { id } = await params;
  return <RoomClient roomId={id} />;
}
