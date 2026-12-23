// Sound. The cues come from blood.wasm. A small synth stands in if it is not there.
import { wasm } from "./wasm.js";

export const TICK = 0, DROP = 1, POP = 2, STAMP = 3, CALL = 4, DONE = 5, FAIL = 6, PRESS = 7;

// Least time between two cues of one kind, in ms. Then the loudness.
const GAP = [90, 200, 260, 160, 900, 900, 900, 60];
const GAIN = [0.22, 0.6, 0.26, 0.5, 0.6, 0.6, 0.5, 0.4];

let ctx = null, out = null, muted = false, lastAny = 0;
const last = new Array(8).fill(-1e9), cache = new Map();
try { muted = localStorage.getItem("factory-muted") === "1"; } catch {}

// Browsers allow sound only after a gesture.
function wake() {
  if (muted) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ sampleRate: 48000 }); } catch { return; }
    const shelf = ctx.createBiquadFilter(), squeeze = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = 0.8;
    shelf.type = "highshelf"; shelf.frequency.value = 5200; shelf.gain.value = -6;
    squeeze.threshold.value = -12; squeeze.ratio.value = 6; squeeze.attack.value = 0.002; squeeze.release.value = 0.09;
    out.connect(shelf).connect(squeeze).connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}
for (const t of ["pointerdown", "keydown", "drop"]) addEventListener(t, wake, { capture: true, passive: true });

// kind, loudness 0..1. Busy streams pass a low loudness.
export function play(kind, loud = 1) {
  if (muted || !ctx || ctx.state !== "running") return;
  const now = performance.now(), small = kind === TICK || kind === POP;
  if (now - last[kind] < GAP[kind]) return;
  if (small && (document.hidden || now - lastAny < 70)) return;
  last[kind] = lastAny = now;
  const variant = Math.floor(Math.random() * 8);
  const buf = cue(kind, variant);
  const g = ctx.createGain();
  g.gain.value = GAIN[kind] * loud * (0.85 + Math.random() * 0.15);
  g.connect(out);
  if (buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(g); s.start(); }
  else synth(kind, variant, g);
}

function cue(kind, variant) {
  const key = kind * 8 + variant;
  if (cache.has(key)) return cache.get(key);
  const w = wasm();
  if (!w) return null;
  let buf = null;
  try {
    const frames = w.sfx_render(kind, variant) >>> 0;
    if (frames > 0 && frames <= 48000 * 5) {
      const from = new Float32Array(w.memory.buffer, w.sfx_ptr() >>> 0, frames * 2);
      buf = ctx.createBuffer(2, frames, 48000);
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) { l[i] = from[i * 2]; r[i] = from[i * 2 + 1]; }
    }
  } catch { buf = null; }
  cache.set(key, buf);
  return buf;
}

// [start Hz, end Hz, seconds, delay, wave]
const NOTES = [
  [[1500, 900, 0.03, 0, "triangle"]],
  [[240, 90, 0.16, 0, "sine"], [620, 980, 0.09, 0.1, "sine"]],
  [[420, 210, 0.05, 0, "sine"]],
  [[150, 60, 0.12, 0, "triangle"], [900, 300, 0.025, 0, "square"]],
  [[392, 392, 0.3, 0, "sine"], [523, 523, 0.42, 0.16, "sine"]],
  [[330, 330, 0.24, 0, "sine"], [494, 494, 0.24, 0.12, "sine"], [659, 659, 0.5, 0.24, "sine"]],
  [[196, 175, 0.26, 0, "triangle"], [147, 110, 0.4, 0.18, "triangle"]],
  [[300, 140, 0.05, 0, "triangle"]],
];
function synth(kind, variant, g) {
  const bend = 2 ** ((variant - 3.5) / 24), t0 = ctx.currentTime + 0.005;
  for (const [a, b, len, wait, wave] of NOTES[kind]) {
    const o = ctx.createOscillator(), e = ctx.createGain(), t = t0 + wait;
    o.type = wave;
    o.frequency.setValueAtTime(a * bend, t);
    o.frequency.exponentialRampToValueAtTime(b * bend, t + len);
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(wave === "square" ? 0.08 : 0.5, t + 0.006);
    e.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(e).connect(g);
    o.start(t); o.stop(t + len + 0.02);
  }
}

export function bindMute(button) {
  const show = () => {
    button.setAttribute("aria-pressed", String(muted));
    button.title = muted ? "sound off" : "sound on";
  };
  button.addEventListener("click", () => {
    muted = !muted;
    try { localStorage.setItem("factory-muted", muted ? "1" : "0"); } catch {}
    show();
    if (!muted) { wake(); setTimeout(() => play(PRESS), 40); }
  });
  show();
}
