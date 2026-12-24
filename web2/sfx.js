// Sound. The cues come from klectr.wasm. A small synth stands in if it is not there.
import { wasm, wasmReady } from "./wasm.js";
import { Mixer, Hum, GAIN, MASTER, LEVEL } from "./mix.js";

export const TICK = 0, TAKE = 1, POP = 2, PASS = 3, CALL = 4, DONE = 5, FAIL = 6, PRESS = 7, CHIRP = 8, WHOOSH = 9, BLUB = 10, SLEEP = 11, BEAM = 12, HUM = 13, HATCH = 14, BREAK = 15, FREEZE = 16;

let ctx = null, out = null, muted = false, humT = 0, used = 0, resting = false, watch = 0;
const mixer = new Mixer(), hum = new Hum(), cache = new Map(), loops = {};
try { muted = localStorage.getItem("abduct-muted") === "1"; } catch {}

// Browsers allow sound only after a gesture.
function wake(e, force) {
  if (muted && !force) return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ sampleRate: 48000 }); } catch { return; }
    out = chain(ctx); used = performance.now(); watch = setInterval(rest, 2000);
  }
  if (ctx.state === "suspended" && !resting && !document.hidden) ctx.resume().catch(() => {});
}
// The levels are in mix.js. Here is only a wall against sums that are too loud. It adds 1.7 dB by itself, and the gain takes that away.
export function chain(ctx) {
  const wall = ctx.createDynamicsCompressor(), out = ctx.createGain(); out.gain.value = MASTER * .8213;
  wall.threshold.value = -3; wall.knee.value = 0; wall.ratio.value = 20; wall.attack.value = .001; wall.release.value = .08;
  out.connect(wall).connect(ctx.destination);
  return out;
}
// An open audio device costs power, also when it plays silence. After some seconds with no sound it rests.
function rest() { if (!resting && ctx.state === "running" && performance.now() - used > 4000) { resting = true; ctx.suspend().catch(() => {}); } }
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
  // Many variants: keep the newest, and make the others again when they come.
  if (cache.size >= 60) for (const k of cache.keys()) if (k !== BEAM * 64 && k !== HUM * 64) { cache.delete(k); break; }
  cache.set(key, buf);
  return buf;
}
function panner(at) {
  if (!ctx.createStereoPanner) return ctx.createGain();
  const p = ctx.createStereoPanner(); p.pan.value = at; return p;
}
// A place on the page as a place between the speakers. Never fully to one side.
const side = (x) => x == null ? 0 : Math.max(-.7, Math.min(.7, (x / innerWidth - .5) * 1.4));

export function play(kind, { loud = 1, x = null, variant = null } = {}) {
  if (muted || !ctx || (ctx.state !== "running" && !resting)) return;
  const p = mixer.ask(kind, performance.now(), { loud, variant, hidden: document.hidden });
  if (!p) return;
  used = performance.now();
  if (resting) { resting = false; ctx.resume().then(() => sound(ctx, out, kind, p, x)).catch(() => {}); } else sound(ctx, out, kind, p, x);
}
function sound(ctx, out, kind, p, x) {
  const g = ctx.createGain(); g.gain.value = p.gain;
  const f = ctx.createBiquadFilter(); f.type = "highshelf"; f.frequency.value = 1400; f.gain.value = p.shine || 0;
  g.connect(f).connect(panner(side(x))).connect(out);
  const buf = cue(kind, p.variant);
  if (buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = p.rate; s.connect(g); s.start(); }
  else synth(kind, p.variant, g, p.rate);
}
// For the sound board: one play as the page makes it, each time a little different, with no rules about time.
export async function previewAny(kind) {
  await wasmReady; wake(null, true); if (!ctx) return 0;
  used = performance.now() + 5000; resting = false; await ctx.resume();
  const p = mixer.vary(kind); sound(ctx, out, kind, { ...p, gain: LEVEL(kind, p.variant) }, null);
  return (cue(kind, p.variant)?.duration || .5) / p.rate;
}

// For the sound board in dev/: one cue exactly as the page plays it, with no rules about time. The loops play for some seconds.
export async function preview(kind, variant) {
  await wasmReady; wake(null, true); if (!ctx) return 0;
  used = performance.now() + 5000; resting = false; await ctx.resume();
  const loop = kind === BEAM || kind === HUM, buf = cue(kind, variant), t = ctx.currentTime;
  if (!loop) { sound(ctx, out, kind, { variant, gain: LEVEL(kind, variant), rate: 1 }, null); return buf ? buf.duration : .5; }
  if (!buf) return 0;
  const g = ctx.createGain(), s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(g).connect(out);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(GAIN[kind], t + .3); g.gain.setValueAtTime(GAIN[kind], t + 3.7); g.gain.linearRampToValueAtTime(0, t + 4); s.start(t); s.stop(t + 4.05);
  return 4;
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
// The stage calls this on each frame: beam 0..1, speed 0..1, place x, if the user is here, if the UFO sleeps, and if the beam is only its soft light.
export function engine(light, speed, x, here, asleep = false, soft = false) {
  if (!ctx) return;
  const t = ctx.currentTime, { beam, hum: tone } = hum.loops(light, here, asleep, soft, t), heard = beam > .02 || tone > 0;
  if (resting && heard && !muted && !document.hidden) { resting = false; used = performance.now(); ctx.resume().catch(() => {}); }
  if (ctx.state !== "running") return;
  if (heard && !muted && !document.hidden) used = performance.now();
  if (t - humT < .05 && t >= humT) return;
  humT = t;
  const quiet = muted || document.hidden;
  const set = (kind, vol, rate) => {
    if (!loops[kind] && vol < .001) return;
    const l = loop(kind);
    const v = quiet ? 0 : vol, put = (key, param, value, tol, s) => { if (Math.abs((l[key] ?? 9) - value) > tol) { l[key] = value; param.setTargetAtTime(value, t, s); } };
    put("v", l.gain.gain, v, v ? .0008 : 0, .12); if (v) { put("r", l.rate, l.base * rate, .004 * l.base, .1); if (l.pan.pan) put("p", l.pan.pan, side(x), .02, .08); }
  };
  set(BEAM, beam * GAIN[BEAM], .94 + speed * .22);
  set(HUM, GAIN[HUM] * (1 + speed * 1.6) * tone, .92 + speed * .42);
}
document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  for (const k in loops) if (document.hidden) { loops[k].gain.gain.setTargetAtTime(0, ctx.currentTime, .05); loops[k].v = 0; }
  if (!document.hidden && !muted && !resting) ctx.resume().catch(() => {});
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
  [], [],                                                        // the loops have their own stand-in
  [[150, 420, .24, 0, "sine"], [1180, 1180, .2, .25, "sine"]],
  [[1900, 700, .06, 0, "triangle"], [2300, 1700, .14, .1, "sine"], [1600, 1300, .16, .24, "sine"], [180, 90, .3, .42, "sine"]],
  [[330, 110, .5, 0, "sine"], [1975, 1975, .22, .55, "sine"]],
];
function synth(kind, variant, g, rate = 1) {
  const bend = rate * 2 ** (((variant % 8) - 3.5) / (kind === CHIRP ? 9 : 24)), t0 = ctx.currentTime + .005;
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
    try { localStorage.setItem("abduct-muted", muted ? "1" : "0"); } catch {}
    show();
    if (!muted) { wake(); setTimeout(() => play(PRESS), 40); }
    else if (ctx) for (const k in loops) { loops[k].gain.gain.setTargetAtTime(0, ctx.currentTime, .03); loops[k].v = 0; }
  });
  show();
}
