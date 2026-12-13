"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Game, type UiState } from "@/client/game";
import { Confetti } from "@/client/confetti";
import { addFinished } from "@/client/history";
import { play } from "@/client/audio";
import { SoundControl } from "@/client/sound-control";
import { getName, getPid, setName } from "@/client/identity";
import { MAX_PLAYERS } from "@/lib/puzzle";

export function RoomClient({ roomId }: { roomId: string }) {
  const saved = useSyncExternalStore(noopSubscribe, getName, () => "");
  const [chosen, setNameState] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const name = chosen ?? (saved || null);

  const submit = () => {
    if (!draft.trim()) return;
    setName(draft);
    setNameState(draft.trim());
  };

  if (!name) {
    return (
      <div className="center">
        <div className="modal pop">
          <div className="modal-emoji">🧩</div>
          <h2>Gabung puzzle</h2>
          <p>
            Room <b className="mono">{roomId.toUpperCase()}</b>. Masukkan nama supaya teman tahu siapa kamu.
          </p>
          <input
            className="field"
            autoFocus
            placeholder="Nama kamu"
            value={draft}
            maxLength={24}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
          <button className="btn big" disabled={!draft.trim()} onClick={submit}>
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
  const [shareOpen, setShareOpen] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [done, setDone] = useState<{ secs: number } | null>(null);
  const [burst, setBurst] = useState(0);
  const [hint, setHint] = useState(true);
  const code = roomId.toUpperCase();

  useEffect(() => {
    const g = new Game(canvasRef.current!, roomId, getPid(), name, setUi);
    g.onComplete = () => {
      const secs = Math.round((Date.now() - startedAt) / 1000);
      setDone({ secs });
      const st = g.snapshot();
      if (st.config) {
        addFinished({
          room: roomId,
          imageUrl: st.config.imageUrl,
          pieces: st.total,
          secs,
          players: st.players.map((p) => p.name),
          at: Date.now(),
        });
      }
      setBurst((b) => b + 1);
      navigator.vibrate?.([40, 60, 40, 60, 120]);
    };
    gameRef.current = g;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __game: Game }).__game = g;
    return () => g.destroy();
  }, [roomId, name, startedAt]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(() => setHint(false), 7000);
    return () => clearTimeout(t);
  }, []);

  const link = typeof window === "undefined" ? "" : `${location.origin}/r/${roomId}`;
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  async function copy(text: string, msg: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast(msg);
      play("copy");
    } catch {
      setToast("Tidak bisa menyalin otomatis");
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: "Main puzzle bareng", text: `Gabung puzzle-ku! Kode: ${code}`, url: link });
    } catch {
      /* cancelled */
    }
  }

  const status = ui?.status ?? "connecting";
  const pct = ui && ui.total ? Math.round((ui.placed / ui.total) * 100) : 0;
  const ready = status === "playing" || status === "reconnecting";

  return (
    <div className="room">
      <canvas ref={canvasRef} />

      <div className="topbar">
        <Link href="/" className="pill iconpill" aria-label="Kembali ke beranda">
          ←
        </Link>
        <button className="pill codepill" onClick={() => (setShareOpen(true), play("click"))} aria-label={`Kode room ${code}, ketuk untuk ajak teman`}>
          <span className="muted">Kode</span>
          <b className="mono">{code}</b>
        </button>
        <div className="pill players" title="Pemain di room">
          {ui?.players.map((p) => (
            <span key={p.id} className="dot" style={{ background: p.color }} title={p.name}>
              {p.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
          <span className="muted">
            {ui?.players.length ?? 0}/{MAX_PLAYERS}
          </span>
        </div>
        <div className="spacer" />
        <button className="btn invite" onClick={() => (setShareOpen(true), play("click"))} aria-label="Ajak teman">
          <span aria-hidden>＋</span>
          <span className="invite-label">Ajak teman</span>
        </button>
      </div>

      {ui?.total ? (
        <div className="progress" aria-label={`Progres ${pct}%`}>
          <div className="bar" style={{ width: `${pct}%` }} />
          <span>{pct}%</span>
        </div>
      ) : null}

      {showRef && ui?.config && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="ref" src={ui.config.imageUrl} alt="Gambar referensi" onClick={() => setShowRef(false)} />
      )}

      <div className="tools">
        <SoundControl variant="tool" />
        <button className={`tool ${showRef ? "on" : ""}`} onClick={() => (setShowRef((v) => !v), play("click"))} aria-label="Gambar referensi">
          <span>🖼️</span>
          <small>Contoh</small>
        </button>
        <button className="tool" onClick={() => (gameRef.current?.zoomBy(1.3), play("click"))} aria-label="Perbesar">
          <span>＋</span>
          <small>Zoom</small>
        </button>
        <button className="tool" onClick={() => (gameRef.current?.zoomBy(0.77), play("click"))} aria-label="Perkecil">
          <span>－</span>
          <small>Kecil</small>
        </button>
        <button className="tool" onClick={() => (gameRef.current?.fit(), play("click"))} aria-label="Lihat semua">
          <span>⤢</span>
          <small>Semua</small>
        </button>
      </div>

      {hint && ready && !done && (
        <div className="hint" onClick={() => setHint(false)}>
          Seret potongan untuk menyusun. Geser area kosong untuk menggeser, cubit atau scroll untuk zoom.
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
      {status === "reconnecting" && <div className="toast">Menyambung ulang…</div>}

      {(status === "connecting" || status === "loading") && (
        <div className="center">
          <div className="loader">
            <div className="spinner" />
            {status === "loading" ? "Memotong puzzle…" : "Menghubungkan…"}
          </div>
        </div>
      )}

      {shareOpen && (
        <div className="center backdrop" onClick={() => setShareOpen(false)}>
          <div className="modal pop" onClick={(e) => e.stopPropagation()}>
            <h2>Ajak teman main</h2>
            <p>Teman bisa ketik kode ini di beranda, atau buka link-nya langsung.</p>
            <button className="bigcode mono" onClick={() => copy(code, "Kode disalin")}>
              {code}
            </button>
            <button className="btn secondary big" onClick={() => copy(link, "Link disalin")}>
              Salin link
            </button>
            {canShare && (
              <button className="btn big" onClick={nativeShare}>
                Bagikan…
              </button>
            )}
            <button className="linkbtn" onClick={() => setShareOpen(false)}>
              Tutup
            </button>
          </div>
        </div>
      )}

      <Confetti burst={burst} />
      {done && (
        <div className="center backdrop soft">
          <div className="modal pop celebrate">
            <div className="modal-emoji bounce">🎉</div>
            <h2>Puzzle selesai!</h2>
            <p>
              {ui?.total} potongan
              {done.secs > 2 ? ` dalam ${fmt(done.secs)}` : ""}
              {ui && ui.players.length > 1 ? ` bersama ${ui.players.length} pemain` : ""}.
            </p>
            <div className="players center-row">
              {ui?.players.map((p) => (
                <span key={p.id} className="dot lg" style={{ background: p.color }} title={p.name}>
                  {p.name.slice(0, 1).toUpperCase()}
                </span>
              ))}
            </div>
            <Link href="/" className="btn big">
              Main lagi
            </Link>
            <button className="linkbtn" onClick={() => setDone(null)}>
              Lihat hasilnya
            </button>
          </div>
        </div>
      )}

      {status === "full" && <Notice title="Room penuh" text={`Room ini sudah berisi ${MAX_PLAYERS} pemain.`} />}
      {status === "notFound" && (
        <Notice title="Room tidak ditemukan" text={`Kode ${code} tidak ada. Cek lagi kodenya atau buat room baru.`} />
      )}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="center backdrop">
      <div className="modal pop">
        <div className="modal-emoji">😕</div>
        <h2>{title}</h2>
        <p>{text}</p>
        <Link href="/" className="btn big">
          Ke beranda
        </Link>
      </div>
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return m ? `${m} menit ${s % 60} detik` : `${s} detik`;
}

const noopSubscribe = () => () => {};
