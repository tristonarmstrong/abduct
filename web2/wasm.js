// Loads klectr.wasm one time. `goo` and `dust` work without it too, only with less life.
let ex = null;
const needs = ["sfx_render", "sfx_ptr", "goo_init", "goo_step", "goo_poke", "goo_ptr", "goo_count", "dust_init", "dust_step", "dust_burst", "dust_ptr"];

export const wasm = () => ex;
export const wasmReady = (async () => {
  try {
    const res = await fetch(new URL("klectr.wasm", import.meta.url));
    if (!res.ok) return null;
    const { instance } = await WebAssembly.instantiate(await res.arrayBuffer(), {});
    if (!(instance.exports.memory instanceof WebAssembly.Memory) || needs.some((n) => typeof instance.exports[n] !== "function")) return null;
    return (ex = instance.exports);
  } catch { return null; }
})();

export const BALLS = 32;
export const SLOTS = 16;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---- goo: 32 balls (x, y, radius, glow) in a space of 0..1

const own = new Map();
export const goo = {
  init(slot, seed) {
    if (ex) return ex.goo_init(slot, seed);
    own.set(slot, { t: seed % 100, level: 0, jolt: 0, x: .5, y: .5, pull: 0, out: new Float32Array(BALLS * 4) });
  },
  step(slot, dt, px, py, pull, level, heat) {
    if (ex) return ex.goo_step(slot, dt, px, py, pull, level, heat);
    const g = own.get(slot); if (!g) return;
    const k = 1 - Math.exp(-dt / 420), q = 1 - Math.exp(-dt / 130);
    g.t += (dt / 1000) * (1 + heat); g.level += (level - g.level) * k; g.jolt *= Math.exp(-dt / 300);
    g.pull += (pull - g.pull) * q; g.x += (px - g.x) * q; g.y += (py - g.y) * q;
    const top = .84 - .70 * g.level, rows = 5, half = .10 + .22 * Math.min(1, g.level * 1.6);
    for (let i = 0; i < BALLS; i++) {
      const c = i % 6, r = (i / 6) | 0, f = r / rows, o = i * 4, s = Math.sin(g.t * (1 + (i % 5) * .13) + i * 1.7);
      let x = .5 + ((c - 2.5 + (r % 2 ? .22 : -.22)) / 2.7) * half * (1 - .25 * f * f) + s * (.008 + .05 * g.jolt), y = .84 + (top + .06 - .84) * f + Math.cos(g.t * 1.2 + i) * (.008 + .05 * g.jolt), rad = .088;
      if (i >= 26) { const a = (i - 25) / 6; x += (g.x - x) * g.pull * a * .9; y += (g.y - y) * g.pull * a * .9; rad = .07 - .03 * a * g.pull; }
      g.out[o] = clamp(x, .1, .9); g.out[o + 1] = clamp(y, .06, .87); g.out[o + 2] = rad; g.out[o + 3] = clamp(.3 + .3 * s + heat * .3 + g.jolt * .6, 0, 1);
    }
  },
  poke(slot, x, y, force) { if (ex) return ex.goo_poke(slot, x, y, force); const g = own.get(slot); if (g) g.jolt = Math.min(1, g.jolt + force); },
  balls(slot) { return ex ? new Float32Array(ex.memory.buffer, ex.goo_ptr(slot) >>> 0, BALLS * 4) : own.get(slot).out; },
};

// ---- dust: x, y, depth, glow. The height of the page is 1.

let mine = null, mineN = 0, wide = 1, count = 0;
export const dust = {
  init(n, aspect, seed) {
    count = n; wide = aspect;
    if (ex) return ex.dust_init(n, aspect, seed);
    mine = new Float32Array(n * 4); mineN = n;
    for (let i = 0; i < n; i++) { mine[i * 4] = Math.random() * aspect; mine[i * 4 + 1] = Math.random(); mine[i * 4 + 2] = Math.random(); mine[i * 4 + 3] = .15 + Math.random() * .25; }
  },
  step(dt, px, py, vx, vy, bx, by, beam) {
    if (ex) return ex.dust_step(dt, px, py, vx, vy, bx, by, beam);
    const s = dt / 1000;
    for (let i = 0; i < mineN; i++) {
      const o = i * 4, z = mine[o + 2]; let x = mine[o] + s * .006 * (z + .3), y = mine[o + 1] - s * .008 * (z + .2);
      const dx = x - px, dy = y - py, d = dx * dx + dy * dy;
      if (d < .012) { x += dx * s * 1.6; y += dy * s * 1.6; }
      if (beam > 0) { const ex_ = bx - x, ey = by - y, e = Math.hypot(ex_, ey); if (e < .4 && ey < 0) { x += ex_ * s * beam * 1.4; y += ey * s * beam * 1.4; if (e < .03) { x = Math.random() * wide; y = 1; } } }
      if (y < 0) y = 1; if (x > wide) x = 0;
      mine[o] = x; mine[o + 1] = y;
    }
  },
  burst(x, y, n, force) { if (ex) ex.dust_burst(x, y, n, force); },
  data() { return ex ? new Float32Array(ex.memory.buffer, ex.dust_ptr() >>> 0, count * 4) : mine; },
  get count() { return count; },
};
