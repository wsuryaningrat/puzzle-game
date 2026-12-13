"use client";

import { useState, useSyncExternalStore } from "react";
import { AMBIENTS, getServerSettings, getSettings, play, subscribeSettings, unlockAudio, updateSettings } from "./audio";

/** Speaker button with a small panel: sound effects, ambient sound, volume. */
export function SoundControl({ variant }: { variant: "tool" | "pill" }) {
  const s = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const [open, setOpen] = useState(false);
  const muted = !s.sfx && s.ambient === "off";
  const icon = muted || s.volume === 0 ? "🔇" : "🔊";

  return (
    <div className={`sound sound-${variant}`}>
      <button
        className={variant === "tool" ? "tool" : "pill iconpill"}
        aria-label="Pengaturan suara"
        aria-expanded={open}
        onClick={() => {
          unlockAudio();
          setOpen((o) => !o);
          play("click");
        }}
      >
        <span>{icon}</span>
        {variant === "tool" && <small>Suara</small>}
      </button>
      {open && (
        <div className="sound-panel pop" role="dialog" aria-label="Pengaturan suara">
          <div className="sound-row">
            <span>Efek suara</span>
            <button
              className={`switch ${s.sfx ? "on" : ""}`}
              role="switch"
              aria-checked={s.sfx}
              onClick={() => {
                updateSettings({ sfx: !s.sfx });
                if (!s.sfx) setTimeout(() => play("snap"), 30);
              }}
            >
              <i />
            </button>
          </div>
          <div className="sound-label">Suara latar</div>
          <div className="amb-grid">
            {AMBIENTS.map((a) => (
              <button
                key={a.id}
                className={`amb ${s.ambient === a.id ? "sel" : ""}`}
                aria-pressed={s.ambient === a.id}
                onClick={() => {
                  unlockAudio();
                  updateSettings({ ambient: a.id });
                  play("click");
                }}
              >
                <span>{a.icon}</span>
                <small>{a.label}</small>
              </button>
            ))}
          </div>
          <label className="sound-row vol">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={s.volume}
              onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
            />
          </label>
          <button className="linkbtn" onClick={() => setOpen(false)}>
            Tutup
          </button>
        </div>
      )}
    </div>
  );
}
