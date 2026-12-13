"use client";

import { useSyncExternalStore } from "react";
import { clearFinished, getFinished, getFinishedServer, subscribeFinished } from "@/client/history";
import { thumbFor } from "@/lib/samples";

export function FinishedGallery() {
  const list = useSyncExternalStore(subscribeFinished, getFinished, getFinishedServer);
  return (
    <aside className="finished card">
      <div className="finished-head">
        <h2>🏆 Puzzle selesai</h2>
        {list.length > 0 && (
          <button className="linkbtn small" onClick={clearFinished}>
            Hapus
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="muted empty">Puzzle yang kamu selesaikan akan muncul di sini.</p>
      ) : (
        <div className="finished-list">
          {list.map((f) => (
            <a key={f.room + f.at} className="finished-item" href={`/r/${f.room}`} title="Buka room ini lagi">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbFor(f.imageUrl)} alt="" loading="lazy" />
              <div>
                <b>{f.pieces} potongan</b>
                <span className="muted">
                  {fmt(f.secs)}
                  {f.players.length > 1 ? ` · ${f.players.length} pemain` : ""}
                </span>
                <span className="muted tiny">{new Date(f.at).toLocaleDateString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
            </a>
          ))}
        </div>
      )}
    </aside>
  );
}

function fmt(s: number) {
  if (s < 3) return "selesai";
  const m = Math.floor(s / 60);
  return m ? `${m}m ${s % 60}d` : `${s} detik`;
}
