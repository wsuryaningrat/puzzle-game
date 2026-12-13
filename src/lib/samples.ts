export type Sample = { url: string; thumb?: string; w: number; h: number; label: string };
export type Category = { id: string; label: string; items: Sample[] };

const S = (file: string, label: string): Sample => ({ url: `/samples/${file}.svg`, w: 1600, h: 1067, label });

// Public-domain artworks served from Wikimedia Commons.
const C = (file: string, label: string, w: number, h: number): Sample => {
  const base = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, "_"))}`;
  return { url: `${base}?width=1600`, thumb: `${base}?width=400`, w, h, label };
};

export const CATEGORIES: Category[] = [
  {
    id: "alam",
    label: "Pemandangan",
    items: [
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
    ],
  },
  {
    id: "lukisan",
    label: "Lukisan Klasik",
    items: [
      C("Vincent van Gogh, The Starry Night (1889), MoMA.jpg", "Malam Berbintang · Van Gogh", 1920, 1440),
      C("Vincent van Gogh - Starry Night - Google Art Project.jpg", "Malam di Sungai Rhône · Van Gogh", 1920, 1483),
      C("Raden Sarief Bustaman Saleh - The Eruption of Mt Merapi, by Day (1865).jpg", "Letusan Merapi · Raden Saleh", 1920, 1139),
      C("Raden Saleh - Merapi, Eruption by Night (1865).jpg", "Merapi Malam · Raden Saleh", 1229, 788),
      C("A Flood on Java 1865-1876 Raden Saleh.jpg", "Banjir di Jawa · Raden Saleh", 1920, 1389),
      C("Monet - Impression, Sunrise.jpg", "Impresi Matahari Terbit · Monet", 1920, 1489),
      C("Claude Monet, The Japanese Footbridge, 1899, NGA 74796.jpg", "Jembatan Jepang · Monet", 1920, 1548),
      C("Claude Monet - Water Lilies - 1906, Ryerson.jpg", "Bunga Lili Air · Monet", 1920, 1845),
      C("Pieter Bruegel the Elder - Hunters in the Snow (Winter) - Google Art Project.jpg", "Pemburu di Salju · Bruegel", 1920, 1366),
      C("Aivazovsky, Ivan - The Ninth Wave.jpg", "Ombak Kesembilan · Aivazovsky", 1920, 1268),
      C("Georges Seurat - A Sunday on La Grande Jatte -- 1884 - Google Art Project.jpg", "La Grande Jatte · Seurat", 1920, 1278),
      C("Sandro Botticelli - La nascita di Venere - Google Art Project - edited.jpg", "Kelahiran Venus · Botticelli", 1920, 1206),
      C("Cole Thomas The Oxbow (The Connecticut River near Northampton 1836).jpg", "The Oxbow · Thomas Cole", 1920, 1304),
      C("Albert Bierstadt - Among the Sierra Nevada, California - Google Art Project.jpg", "Sierra Nevada · Bierstadt", 1920, 1148),
      C("Vincent van Gogh - Wheatfield with crows - Google Art Project.jpg", "Ladang Gandum · Van Gogh", 1920, 913),
      C("Vincent van Gogh - Almond blossom - Google Art Project.jpg", "Bunga Almond · Van Gogh", 1920, 1517),
      C("Van Gogh - Terrasse des Cafés an der Place du Forum in Arles am Abend1.jpeg", "Teras Kafe Malam · Van Gogh", 1920, 2521),
      C("Vincent Willem van Gogh 127.jpg", "Bunga Matahari · Van Gogh", 1920, 2423),
      C("Caspar David Friedrich - Wanderer above the Sea of Fog.jpeg", "Pengembara di Lautan Kabut · Friedrich", 1920, 2463),
      C("Claude Monet - Woman with a Parasol - Madame Monet and Her Son - Google Art Project.jpg", "Wanita dengan Payung · Monet", 1920, 2385),
      C("Mona Lisa, by Leonardo da Vinci, from C2RMF retouched.jpg", "Mona Lisa · Leonardo da Vinci", 1920, 2861),
      C("1665 Girl with a Pearl Earring.jpg", "Gadis Anting Mutiara · Vermeer", 1920, 2274),
    ],
  },
  {
    id: "jepang",
    label: "Seni Jepang",
    items: [
      C("The Great Wave off Kanagawa.jpg", "Ombak Besar Kanagawa · Hokusai", 1920, 1324),
      C("Red Fuji southern wind clear morning.jpg", "Fuji Merah · Hokusai", 1920, 1282),
      C("Ejiri in the Suruga province.jpg", "Ejiri di Suruga · Hokusai", 1920, 1305),
      C("Kirifuri Waterfall at Kurokami Mountain in Shimotsuke MET DP141256.jpg", "Air Terjun Kirifuri · Hokusai", 1920, 2717),
      C("Hiroshige, Sudden shower over Shin-Ōhashi bridge and Atake, 1857.jpg", "Hujan di Jembatan · Hiroshige", 1920, 2909),
      C("De pruimenboomgaard te Kameido-Rijksmuseum RP-P-1956-743.jpeg", "Kebun Plum Kameido · Hiroshige", 1920, 2822),
    ],
  },
];

export const SAMPLES: Sample[] = CATEGORIES.flatMap((c) => c.items);

/** Tabs shown in the picker: "Semua" first, then each category. */
export const TABS: Category[] = [{ id: "semua", label: "Semua", items: SAMPLES }, ...CATEGORIES];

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

/** Smaller version of an image for thumbnails, when one exists. */
export function thumbFor(url: string) {
  return url.includes("Special:FilePath/") ? url.replace(/\?width=\d+/, "?width=400") : url;
}
