"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Game, type UiState } from "@/client/game";
import { getName, getPid, setName } from "@/client/identity";
import { MAX_PLAYERS } from "@/lib/puzzle";

export function RoomClient({ roomId }: { roomId: string }) {
  const saved = useSyncExternalStore(noopSubscribe, getName, () => "");
  const [chosen, setNameState] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const name = chosen ?? (saved || null);

  if (!name) {
    return (
      <div className="center">
        <div className="modal">
          <h2>Gabung puzzle</h2>
          <p>Masukkan nama supaya teman tahu siapa kamu.</p>
          <input
            className="field"
            autoFocus
            placeholder="Nama kamu"
            value={draft}
            maxLength={24}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && draft.trim() && (setName(draft), setNameState(draft.trim()))}
          />
          <button
            className="btn"
            disabled={!draft.trim()}
            onClick={() => {
              setName(draft);
              setNameState(draft.trim());
            }}
          >
            Masuk
          </button>
        </div>
      </div>
    );
  }
  return <Board roomId={roomId} name={name} />;
}

function Board({ roomId, name }: { roomId: string; name: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [ui, setUi] = useState<UiState | null>(null);
  const [showRef, setShowRef] = useState(false);
  const [toast, setToast] = useState("");
  const [startedAt] = useState(() => Date.now());
  const [doneSecs, setDoneSecs] = useState<number | null>(null);

  useEffect(() => {
    const g = new Game(canvasRef.current!, roomId, getPid(), name, (s) => {
      setUi(s);
      if (s.complete) setDoneSecs((d) => d ?? Math.round((Date.now() - startedAt) / 1000));
    });
    gameRef.current = g;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __game: Game }).__game = g;
    return () => g.destroy();
  }, [roomId, name, startedAt]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  async function share() {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: "Main puzzle bareng", url });
      else {
        await navigator.clipboard.writeText(url);
        setToast("Link disalin. Kirim ke teman!");
      }
    } catch {
      /* user cancelled */
    }
  }

  const status = ui?.status ?? "connecting";
  const pct = ui && ui.total ? Math.round((ui.placed / ui.total) * 100) : 0;

  return (
    <div className="room">
      <canvas ref={canvasRef} />

      <div className="topbar">
        <Link href="/" className="pill" aria-label="Beranda">
          🧩
        </Link>
        <div className="pill players" title="Pemain di room">
          {ui?.players.map((p) => (
            <span key={p.id} className="dot" style={{ background: p.color }} title={p.name}>
              {p.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
          <span style={{ color: "var(--muted)" }}>
            {ui?.players.length ?? 0}/{MAX_PLAYERS}
          </span>
        </div>
        {ui?.total ? <div className="pill">{pct}%</div> : null}
        <div className="spacer" />
        <button className="btn small" onClick={share}>
          Ajak teman
        </button>
      </div>

      {showRef && ui?.config && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="ref" src={ui.config.imageUrl} alt="Gambar referensi" />
      )}

      <div className="tools">
        <button className={`tool ${showRef ? "on" : ""}`} onClick={() => setShowRef((v) => !v)} title="Gambar referensi">
          🖼
        </button>
        <button className="tool" onClick={() => gameRef.current?.zoomBy(1.25)} title="Perbesar">
          +
        </button>
        <button className="tool" onClick={() => gameRef.current?.zoomBy(0.8)} title="Perkecil">
          −
        </button>
        <button className="tool" onClick={() => gameRef.current?.fit()} title="Lihat semua">
          ⤢
        </button>
      </div>

      {toast && <div className="toast">{toast}</div>}
      {ui?.complete && (
        <div className="banner">
          🎉 Puzzle selesai!{doneSecs !== null && doneSecs > 2 ? ` (${fmt(doneSecs)})` : ""}
        </div>
      )}
      {status === "reconnecting" && <div className="toast">Menyambung ulang…</div>}

      {(status === "connecting" || status === "loading") && (
        <div className="center">{status === "loading" ? "Memotong puzzle…" : "Menghubungkan…"}</div>
      )}
      {status === "full" && (
        <Notice title="Room penuh" text={`Room ini sudah berisi ${MAX_PLAYERS} pemain.`} />
      )}
      {status === "notFound" && (
        <Notice title="Room tidak ditemukan" text="Link-nya mungkin salah atau room sudah kedaluwarsa." />
      )}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="center">
      <div className="modal">
        <h2>{title}</h2>
        <p>{text}</p>
        <Link href="/" className="btn" style={{ textAlign: "center", textDecoration: "none" }}>
          Buat room baru
        </Link>
      </div>
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return m ? `${m}m ${s % 60}d` : `${s}d`;
}

const noopSubscribe = () => () => {};
