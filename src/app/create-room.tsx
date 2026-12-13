"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { PIECE_OPTIONS } from "@/lib/puzzle";
import { CATEGORIES, DIFFICULTY, normalizeCode, type Sample } from "@/lib/samples";
import { getName, setName } from "@/client/identity";
import { uploadPhoto } from "@/client/upload";

export function JoinByCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const clean = normalizeCode(code);
  const go = () => clean.length >= 4 && router.push(`/r/${clean}`);
  return (
    <section className="card join">
      <h2>Punya kode room dari teman?</h2>
      <div className="joinrow">
        <input
          className="field code"
          placeholder="KODE"
          value={code}
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && go()}
          aria-label="Kode room"
        />
        <button className="btn" onClick={go} disabled={clean.length < 4}>
          Gabung
        </button>
      </div>
    </section>
  );
}

export function CreateRoom() {
  const router = useRouter();
  const [uploads, setUploads] = useState<Sample[]>([]);
  const [cat, setCat] = useState(CATEGORIES[0].id);
  const [selected, setSelected] = useState<Sample>(CATEGORIES[0].items[0]);
  const [pieces, setPieces] = useState(48);
  const saved = useSyncExternalStore(noopSubscribe, getName, () => "");
  const [typed, setNameState] = useState<string | null>(null);
  const name = typed ?? saved;
  const [busy, setBusy] = useState<"" | "upload" | "create">("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // Next keeps this page alive (hidden) while you play, so clear the
  // "creating" state when it is hidden; otherwise the button stays disabled.
  useEffect(() => () => setBusy(""), []);

  const shown = cat === "mine" ? uploads : (CATEGORIES.find((c) => c.id === cat)?.items ?? []);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError("");
    setBusy("upload");
    try {
      const up = await uploadPhoto(f);
      const item = { ...up, label: "Foto kamu" };
      setUploads((cur) => [item, ...cur]);
      setSelected(item);
      setCat("mine");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload gagal");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function create() {
    const img = selected;
    if (!name.trim()) return setError("Isi nama kamu dulu.");
    setName(name);
    setError("");
    setBusy("create");
    try {
      const r = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ imageUrl: img.url, imgW: img.w, imgH: img.h, pieces }),
      });
      const data = (await r.json()) as { id?: string; error?: string };
      if (!r.ok || !data.id) throw new Error(data.error ?? "Gagal membuat room");
      router.push(`/r/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat room");
      setBusy("");
    }
  }

  return (
    <>
      <h2 className="section-title">Buat room baru</h2>
      <section className="card">
        <h2>1. Pilih gambar</h2>
        <div className="tabs" role="tablist">
          {CATEGORIES.map((c) => (
            <button key={c.id} role="tab" aria-selected={cat === c.id} className={`tab ${cat === c.id ? "sel" : ""}`} onClick={() => setCat(c.id)}>
              {c.label} <small>{c.items.length}</small>
            </button>
          ))}
          {uploads.length > 0 && (
            <button role="tab" aria-selected={cat === "mine"} className={`tab ${cat === "mine" ? "sel" : ""}`} onClick={() => setCat("mine")}>
              Foto kamu <small>{uploads.length}</small>
            </button>
          )}
        </div>
        <div className="images">
          <button className="imgopt upload" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <b>＋</b>
            {busy === "upload" ? "Mengupload…" : "Upload foto sendiri"}
          </button>
          {shown.map((img) => {
            const isSel = img.url === selected.url;
            return (
              <button
                key={img.url}
                className={`imgopt ${isSel ? "sel" : ""}`}
                onClick={() => setSelected(img)}
                aria-label={img.label}
                aria-pressed={isSel}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.thumb ?? img.url} alt="" loading="lazy" />
                <span className="caption">{img.label}</span>
                {isSel && <span className="check">✓</span>}
              </button>
            );
          })}
        </div>
        <p className="scrollnote">
          Geser ke samping untuk gambar lainnya.
          {cat !== "alam" && cat !== "mine" && " Lukisan bersumber dari Wikimedia Commons (domain publik)."}
        </p>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </section>

      <section className="card">
        <h2>2. Jumlah potongan</h2>
        <div className="chips">
          {PIECE_OPTIONS.map((n) => (
            <button
              key={n}
              className={`chip ${n === pieces ? "sel" : ""}`}
              onClick={() => setPieces(n)}
              aria-pressed={n === pieces}
            >
              <b>{n}</b>
              <small>{DIFFICULTY[n]}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>3. Nama kamu</h2>
        <input
          className="field"
          placeholder="mis. Wahyu"
          value={name}
          maxLength={24}
          onChange={(e) => setNameState(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && create()}
        />
      </section>

      <button className="btn go" onClick={create} disabled={!!busy}>
        {busy === "create" ? "Membuat room…" : "Buat room & mulai"}
      </button>
      {error && <p className="error">{error}</p>}
    </>
  );
}

const noopSubscribe = () => () => {};
