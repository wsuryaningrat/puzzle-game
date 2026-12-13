// All sounds are synthesized with the Web Audio API, so there are no audio
// files to download or license.

export type Sfx =
  | "click"
  | "pickup"
  | "drop"
  | "snap"
  | "snapOther"
  | "join"
  | "leave"
  | "complete"
  | "copy"
  | "error";

export type Ambient = "off" | "angin" | "hujan" | "ombak" | "hutan";

export const AMBIENTS: { id: Ambient; label: string; icon: string }[] = [
  { id: "off", label: "Mati", icon: "🔇" },
  { id: "angin", label: "Angin", icon: "🍃" },
  { id: "hujan", label: "Hujan", icon: "🌧️" },
  { id: "ombak", label: "Ombak", icon: "🌊" },
  { id: "hutan", label: "Hutan", icon: "🐦" },
];

export type SoundSettings = { sfx: boolean; ambient: Ambient; volume: number };

const KEY = "puzzle:sound";
const DEFAULTS: SoundSettings = { sfx: true, ambient: "angin", volume: 0.6 };

let settings: SoundSettings | null = null;
let settingsJson = "";
const listeners = new Set<() => void>();

export function getSettings(): SoundSettings {
  if (!settings) {
    try {
      settings = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<SoundSettings>) };
    } catch {
      settings = { ...DEFAULTS };
    }
    settingsJson = JSON.stringify(settings);
  }
  return settings;
}
export const getServerSettings = () => DEFAULTS;

export function updateSettings(patch: Partial<SoundSettings>) {
  settings = { ...getSettings(), ...patch };
  const json = JSON.stringify(settings);
  if (json === settingsJson) return;
  settingsJson = json;
  localStorage.setItem(KEY, json);
  applySettings();
  listeners.forEach((l) => l());
}
export function subscribeSettings(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------------------------------------------------------------- engine
let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let ambBus: GainNode;
let noiseWhite: AudioBuffer;
let noiseBrown: AudioBuffer;
let ambientNodes: { stop: () => void } | null = null;
let ambientKind: Ambient = "off";

function makeNoise(c: AudioContext, brown: boolean) {
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.connect(master);
    ambBus = ctx.createGain();
    ambBus.gain.value = 0;
    ambBus.connect(master);
    noiseWhite = makeNoise(ctx, false);
    noiseBrown = makeNoise(ctx, true);
  }
  return ctx;
}

/** Call from any user gesture: browsers only allow audio after one. */
export function unlockAudio() {
  const c = ensure();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  applySettings();
}

if (typeof window !== "undefined") {
  const once = () => {
    unlockAudio();
    window.removeEventListener("pointerdown", once, true);
    window.removeEventListener("keydown", once, true);
  };
  window.addEventListener("pointerdown", once, true);
  window.addEventListener("keydown", once, true);
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  });
}

function applySettings() {
  if (!ctx) return;
  const s = getSettings();
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(s.volume, t, 0.05);
  sfxBus.gain.setTargetAtTime(s.sfx ? 0.9 : 0, t, 0.02);
  if (s.ambient !== ambientKind) {
    const old = ambientNodes;
    ambBus.gain.setTargetAtTime(0, t, 0.4);
    setTimeout(() => old?.stop(), 1500);
    ambientNodes = null;
    ambientKind = s.ambient;
    if (s.ambient !== "off") {
      ambientNodes = startAmbient(ctx, s.ambient);
      ambBus.gain.cancelScheduledValues(t + 0.01);
      ambBus.gain.setTargetAtTime(0.55, t + 0.6, 0.8);
    }
  } else if (s.ambient !== "off") {
    ambBus.gain.setTargetAtTime(0.55, t, 0.3);
  }
}

// ---------------------------------------------------------------- sfx
function tone(
  freq: number,
  dur: number,
  { type = "sine" as OscillatorType, gain = 0.25, to = 0, delay = 0, attack = 0.005 } = {},
) {
  const c = ctx!;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(sfxBus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noiseBurst(dur: number, freq: number, gain: number, delay = 0, q = 1.5) {
  const c = ctx!;
  const t = c.currentTime + delay;
  const src = c.createBufferSource();
  src.buffer = noiseWhite;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(sfxBus);
  src.start(t, Math.random() * 3);
  src.stop(t + dur + 0.02);
}

export function play(kind: Sfx) {
  const c = ensure();
  if (!c || c.state !== "running" || !getSettings().sfx) return;
  switch (kind) {
    case "click":
      tone(720, 0.06, { gain: 0.12, to: 900 });
      break;
    case "pickup":
      tone(330, 0.08, { type: "triangle", gain: 0.12, to: 520 });
      break;
    case "drop":
      tone(200, 0.1, { gain: 0.2, to: 110 });
      noiseBurst(0.04, 900, 0.08);
      break;
    case "snap":
      noiseBurst(0.035, 2400, 0.35, 0, 3);
      tone(1046, 0.25, { type: "triangle", gain: 0.16, delay: 0.02 });
      tone(1568, 0.3, { type: "sine", gain: 0.1, delay: 0.06 });
      break;
    case "snapOther":
      noiseBurst(0.03, 2200, 0.18, 0, 3);
      tone(880, 0.2, { type: "triangle", gain: 0.08, delay: 0.02 });
      break;
    case "join":
      tone(523, 0.14, { type: "triangle", gain: 0.13 });
      tone(784, 0.2, { type: "triangle", gain: 0.13, delay: 0.1 });
      break;
    case "leave":
      tone(587, 0.14, { type: "triangle", gain: 0.1 });
      tone(392, 0.2, { type: "triangle", gain: 0.1, delay: 0.1 });
      break;
    case "copy":
      tone(1200, 0.05, { gain: 0.1 });
      tone(1600, 0.07, { gain: 0.08, delay: 0.05 });
      break;
    case "error":
      tone(180, 0.18, { type: "square", gain: 0.06 });
      tone(150, 0.22, { type: "square", gain: 0.06, delay: 0.15 });
      break;
    case "complete": {
      const notes = [523, 659, 784, 1046, 784, 1046, 1318];
      notes.forEach((f, i) => tone(f, 0.35, { type: "triangle", gain: 0.16, delay: i * 0.11 }));
      tone(262, 1.2, { type: "sine", gain: 0.12, delay: 0.33 });
      for (let i = 0; i < 10; i++) tone(2000 + Math.random() * 2500, 0.15, { gain: 0.04, delay: 0.8 + i * 0.07 });
      break;
    }
  }
}

// ---------------------------------------------------------------- ambient
function loopNoise(c: AudioContext, brown: boolean) {
  const s = c.createBufferSource();
  s.buffer = brown ? noiseBrown : noiseWhite;
  s.loop = true;
  s.start(0, Math.random() * 3);
  return s;
}

function lfo(c: AudioContext, rate: number, depth: number, target: AudioParam) {
  const o = c.createOscillator();
  o.frequency.value = rate;
  const g = c.createGain();
  g.gain.value = depth;
  o.connect(g).connect(target);
  o.start();
  return o;
}

function startAmbient(c: AudioContext, kind: Ambient): { stop: () => void } {
  const nodes: AudioScheduledSourceNode[] = [];
  const timers: ReturnType<typeof setTimeout>[] = [];
  const out = c.createGain();
  out.connect(ambBus);

  const wind = (level: number) => {
    const src = loopNoise(c, true);
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 500;
    f.Q.value = 0.7;
    const g = c.createGain();
    g.gain.value = level;
    src.connect(f).connect(g).connect(out);
    nodes.push(src, lfo(c, 0.07, 300, f.frequency), lfo(c, 0.11, level * 0.5, g.gain));
  };

  const every = (min: number, max: number, fn: () => void) => {
    const tick = () => {
      fn();
      timers.push(setTimeout(tick, min + Math.random() * (max - min)));
    };
    timers.push(setTimeout(tick, min));
  };

  if (kind === "angin") {
    wind(0.9);
    const hi = loopNoise(c, false);
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1200;
    f.Q.value = 0.8;
    const g = c.createGain();
    g.gain.value = 0.03;
    hi.connect(f).connect(g).connect(out);
    nodes.push(hi, lfo(c, 0.05, 500, f.frequency), lfo(c, 0.09, 0.025, g.gain));
  }

  if (kind === "hujan") {
    const src = loopNoise(c, false);
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 900;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 7000;
    const g = c.createGain();
    g.gain.value = 0.12;
    src.connect(hp).connect(lp).connect(g).connect(out);
    nodes.push(src, lfo(c, 0.03, 0.03, g.gain));
    wind(0.35);
    every(40, 160, () => {
      const t = c.currentTime;
      const d = c.createBufferSource();
      d.buffer = noiseWhite;
      const bf = c.createBiquadFilter();
      bf.type = "bandpass";
      bf.frequency.value = 2500 + Math.random() * 4000;
      bf.Q.value = 6;
      const dg = c.createGain();
      dg.gain.setValueAtTime(0.06 + Math.random() * 0.08, t);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      d.connect(bf).connect(dg).connect(out);
      d.start(t, Math.random() * 3);
      d.stop(t + 0.05);
    });
  }

  if (kind === "ombak") {
    const src = loopNoise(c, true);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 700;
    const g = c.createGain();
    g.gain.value = 0.5;
    src.connect(lp).connect(g).connect(out);
    nodes.push(src, lfo(c, 0.09, 0.45, g.gain), lfo(c, 0.09, 400, lp.frequency));
    const foam = loopNoise(c, false);
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2500;
    const fg = c.createGain();
    fg.gain.value = 0.02;
    foam.connect(hp).connect(fg).connect(out);
    nodes.push(foam, lfo(c, 0.09, 0.02, fg.gain));
  }

  if (kind === "hutan") {
    wind(0.4);
    every(1800, 5500, () => {
      const t0 = c.currentTime;
      const base = 2200 + Math.random() * 1800;
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const t = t0 + i * (0.09 + Math.random() * 0.05);
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.setValueAtTime(base, t);
        o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t + 0.05);
        o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.08);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        const pan = c.createStereoPanner?.();
        if (pan) {
          pan.pan.value = Math.random() * 1.6 - 0.8;
          o.connect(g).connect(pan).connect(out);
        } else o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 0.12);
      }
    });
  }

  return {
    stop() {
      timers.forEach(clearTimeout);
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {
          /* already stopped */
        }
      });
      out.disconnect();
    },
  };
}
