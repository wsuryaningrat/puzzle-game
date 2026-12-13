export type Sample = { url: string; w: number; h: number; label: string };

const S = (file: string, label: string): Sample => ({ url: `/samples/${file}.svg`, w: 1600, h: 1067, label });

export const SAMPLES: Sample[] = [
  S("danau", "Danau Gunung"),
  S("sawah", "Sawah Terasering"),
  S("pantai", "Pantai Tropis"),
  S("gunung-berapi", "Gunung Berapi"),
  S("ladang-lavender", "Ladang Lavender"),
  S("hutan-musim-gugur", "Hutan Musim Gugur"),
  S("aurora", "Aurora Malam"),
  S("gurun", "Gurun Senja"),
  S("kota-malam", "Kota Malam"),
  S("sunset", "Senja Pegunungan"),
  S("ocean", "Bawah Laut"),
  S("tiles", "Ubin Warna"),
];

export const DIFFICULTY: Record<number, string> = {
  12: "Sangat mudah",
  24: "Mudah",
  48: "Santai",
  96: "Sedang",
  150: "Menantang",
  300: "Sulit",
  500: "Ahli",
};

export function normalizeCode(raw: string) {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}
