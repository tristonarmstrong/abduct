// Sound. The cues come from klectr.wasm. A small synth stands in if it is not there.
import { wasm, wasmReady } from "./wasm.js";

export const TICK = 0, TAKE = 1, POP = 2, PASS = 3, CALL = 4, DONE = 5, FAIL = 6, PRESS = 7, CHIRP = 8, WHOOSH = 9, BLUB = 10, SLEEP = 11, BEAM = 12, HUM = 13;

// Least time between two cues of one kind in ms, then the loudness. A busy agent must be pleasant for an hour.
const GAP = [110, 200, 420, 200, 900, 900, 900, 60, 160, 420, 260, 3000];
const GAIN = [.16, .55, .17, .42, .62, .6, .46, .34, .42, .22, .26, .13];
const SOFT = new Set([TICK, POP, BLUB, SLEEP, WHOOSH]);     // nobody needs these when the window is hidden

let ctx = null, out = null, muted = false, lastAny = 0, humT = 0;
const last = new Array(12).fill(-1e9), cache = new Map(), loops = {};
try { muted = localStorage.getItem("factory-muted") === "1"; } catch {}

// Browsers allow sound only after a gesture.
function wake() {
  if (muted) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ sampleRate: 48000 }); } catch { return; }
    const soft = ctx.createDynamicsCompressor(), wall = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = .85;
    soft.threshold.value = -20; soft.ratio.value = 3; soft.attack.value = .006; soft.release.value = .18;
    wall.threshold.value = -3; wall.knee.value = 0; wall.ratio.value = 20; wall.attack.value = .001; wall.release.value = .08;
    out.connect(soft).connect(wall).connect(ctx.destination);
  }
  if (ctx.state === "suspended" && !document.hidden) ctx.resume().catch(() => {});
}
for (const t of ["pointerdown", "keydown", "drop", "paste"]) addEventListener(t, wake, { capture: true, passive: true });

// The loops take a moment to make, so make their samples before anyone needs them.
const raw = new Map();
wasmReady.then((w) => {
  if (!w) return;
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 300));
  idle(() => { raw.set(BEAM * 64, samples(BEAM, 0)); idle(() => raw.set(HUM * 64, samples(HUM, 0))); });
});
function samples(kind, variant) {
  const w = wasm();
  if (!w) return null;
  try {
    const n = w.sfx_render(kind, variant) >>> 0;
    if (!n || n > 48000 * 6) return null;
    return new Float32Array(w.memory.buffer, w.sfx_ptr() >>> 0, n * 2).slice();
  } catch { return null; }
}
function cue(kind, variant) {
  const key = kind * 64 + variant;
  if (cache.has(key)) return cache.get(key);
  const from = raw.get(key) || samples(kind, variant); raw.delete(key);
  let buf = null;
  if (from) {
    const n = from.length / 2, l = new Float32Array(n), r = new Float32Array(n);
    for (let i = 0; i < n; i++) { l[i] = from[i * 2]; r[i] = from[i * 2 + 1]; }
    buf = ctx.createBuffer(2, n, 48000); buf.copyToChannel(l, 0); buf.copyToChannel(r, 1);
  }
  cache.set(key, buf);
  return buf;
}
function panner(at) {
  if (!ctx.createStereoPanner) return ctx.createGain();
  const p = ctx.createStereoPanner(); p.pan.value = at; return p;
}
// A place on the page as a place between the speakers. Never fully to one side.
const side = (x) => x == null ? 0 : Math.max(-.7, Math.min(.7, (x / innerWidth - .5) * 1.4));

export function play(kind, { loud = 1, x = null, variant = Math.floor(Math.random() * 8) } = {}) {
  if (muted || !ctx || ctx.state !== "running") return;
  const now = performance.now();
  if (now - last[kind] < GAP[kind] || (SOFT.has(kind) && (document.hidden || now - lastAny < 80))) return;
  last[kind] = lastAny = now;
  const g = ctx.createGain(); g.gain.value = GAIN[kind] * loud * (.88 + Math.random() * .12);
  g.connect(panner(side(x))).connect(out);
  const buf = cue(kind, variant);
  if (buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(g); s.start(); }
  else synth(kind, variant, g);
}

// ---- the two loops of the UFO

function loop(kind) {
  if (loops[kind]) return loops[kind];
  const gain = ctx.createGain(), pan = panner(0), l = { gain, pan, rate: null };
  gain.gain.value = 0; gain.connect(pan).connect(out);
  const buf = cue(kind, 0);
  if (buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(gain); s.start(); l.rate = s.playbackRate; l.base = 1; }
  else {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(); o.type = kind === BEAM ? "sawtooth" : "sine"; o.frequency.value = l.base = kind === BEAM ? 110 : 70;
    f.type = "lowpass"; f.frequency.value = kind === BEAM ? 500 : 200; o.connect(f).connect(gain); o.start(); l.rate = o.frequency;
  }
  return (loops[kind] = l);
}
// The stage calls this on each frame: beam 0..1, speed 0..1, place x, and if the UFO is awake.
export function engine(beam, speed, x, awake) {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  if (t - humT < .05 && t >= humT) return;
  humT = t;
  const quiet = muted || document.hidden;
  const set = (kind, vol, rate) => {
    if (!loops[kind] && vol < .001) return;
    const l = loop(kind);
    l.gain.gain.setTargetAtTime(quiet ? 0 : vol, t, .12); l.rate.setTargetAtTime(l.base * rate, t, .1);
    if (l.pan.pan) l.pan.pan.setTargetAtTime(side(x), t, .08);
  };
  set(BEAM, beam * .20, .94 + speed * .22);
  set(HUM, awake ? .035 + speed * .10 : 0, .92 + speed * .42);
}
document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  for (const k in loops) if (document.hidden) loops[k].gain.gain.setTargetAtTime(0, ctx.currentTime, .05);
  if (!document.hidden && !muted) ctx.resume().catch(() => {});
});

// ---- the stand-in: [start Hz, end Hz, seconds, delay, wave]
const NOTES = [
  [[1500, 1100, .03, 0, "sine"]],
  [[180, 760, .34, 0, "sine"], [360, 1500, .3, .06, "triangle"]],
  [[440, 300, .06, 0, "sine"]],
  [[392, 392, .16, 0, "sine"], [587, 587, .28, .09, "sine"]],
  [[523, 523, .3, 0, "sine"], [784, 784, .45, .17, "sine"]],
  [[392, 392, .24, 0, "sine"], [523, 523, .24, .12, "sine"], [784, 784, .6, .24, "sine"]],
  [[233, 208, .26, 0, "triangle"], [175, 131, .45, .18, "triangle"]],
  [[340, 190, .05, 0, "triangle"]],
  [[620, 990, .09, 0, "sine"], [900, 700, .12, .1, "sine"]],
  [[140, 320, .3, 0, "triangle"]],
  [[150, 320, .1, 0, "sine"]],
  [[120, 90, .8, 0, "sine"]],
];
function synth(kind, variant, g) {
  const bend = 2 ** (((variant % 8) - 3.5) / (kind === CHIRP ? 9 : 24)), t0 = ctx.currentTime + .005;
  for (const [a, b, len, wait, wave] of NOTES[kind]) {
    const o = ctx.createOscillator(), e = ctx.createGain(), t = t0 + wait;
    o.type = wave; o.frequency.setValueAtTime(a * bend, t); o.frequency.exponentialRampToValueAtTime(b * bend, t + len);
    e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(.4, t + .012); e.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(e).connect(g); o.start(t); o.stop(t + len + .02);
  }
}

export function bindMute(button) {
  const show = () => {
    button.setAttribute("aria-pressed", String(muted));
    button.title = muted ? "Sound is off" : "Sound is on";
  };
  button.addEventListener("click", () => {
    muted = !muted;
    try { localStorage.setItem("factory-muted", muted ? "1" : "0"); } catch {}
    show();
    if (!muted) { wake(); setTimeout(() => play(PRESS), 40); }
    else if (ctx) for (const k in loops) loops[k].gain.gain.setTargetAtTime(0, ctx.currentTime, .03);
  });
  show();
}
