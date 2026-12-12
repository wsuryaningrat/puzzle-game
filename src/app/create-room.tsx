"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { PIECE_OPTIONS } from "@/lib/puzzle";
import { getName, setName } from "@/client/identity";
import { uploadPhoto } from "@/client/upload";

type Img = { url: string; w: number; h: number; label: string };

const SAMPLES: Img[] = [
  { url: "/samples/sunset.svg", w: 1600, h: 1067, label: "Senja" },
  { url: "/samples/ocean.svg", w: 1600, h: 1067, label: "Laut" },
  { url: "/samples/tiles.svg", w: 1600, h: 1067, label: "Ubin" },
];

export function CreateRoom() {
  const router = useRouter();
  const [images, setImages] = useState<Img[]>(SAMPLES);
  const [sel, setSel] = useState(0);
  const [pieces, setPieces] = useState(48);
  const saved = useSyncExternalStore(noopSubscribe, getName, () => "");
  const [typed, setNameState] = useState<string | null>(null);
  const name = typed ?? saved;
  const [busy, setBusy] = useState<"" | "upload" | "create">("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);


  async function onFile(f: File | undefined) {
    if (!f) return;
    setError("");
    setBusy("upload");
    try {
      const up = await uploadPhoto(f);
      setImages((cur) => [{ ...up, label: "Foto kamu" }, ...cur]);
      setSel(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload gagal");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function create() {
    const img = images[sel];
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
      <section className="card">
        <h2>1. Pilih gambar</h2>
        <div className="images">
          <button className="imgopt upload" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <b>＋</b>
            {busy === "upload" ? "Mengupload…" : "Upload foto sendiri"}
          </button>
          {images.map((img, i) => (
            <button
              key={img.url}
              className={`imgopt ${i === sel ? "sel" : ""}`}
              onClick={() => setSel(i)}
              aria-label={img.label}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.label} />
            </button>
          ))}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </section>

      <section className="card">
        <h2>2. Jumlah potongan</h2>
        <div className="chips">
          {PIECE_OPTIONS.map((n) => (
            <button key={n} className={`chip ${n === pieces ? "sel" : ""}`} onClick={() => setPieces(n)}>
              {n}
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
