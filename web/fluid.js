// The blood drop. blood.wasm moves it, this file draws it as a red halftone.
// If the wasm is not there, `plainFluid` below moves a simpler drop.
import { wasm, wasmReady } from "./wasm.js";
import { calmMotion } from "./dom.js";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function makeDrop(canvas) {
  const ctx = canvas.getContext("2d");
  const at = { x: 0.5, y: 0.5, pull: 0, level: 0.2 };   // now
  const to = { x: 0.5, y: 0.5, pull: 0, level: 0.2 };   // target
  let sim = null, w = 0, h = 0, image = null, screen = null, period = 0;
  let last = 0, timer = 0, awake = false, slow = 0;

  function size() {
    const r = canvas.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const scale = Math.min(devicePixelRatio || 1, 2);
    const W = Math.round(r.width * scale), H = Math.round(r.height * scale);
    if (canvas.width !== W || canvas.height !== H || !image) {
      canvas.width = W; canvas.height = H;
      image = ctx.createImageData(W, H);
      // Dots 4 css px apart, finer on a small drop.
      period = Math.max(4, Math.round((r.height > 250 ? 4.2 : 3) * scale * Math.SQRT2));
      screen = makeScreen(period);
    }
    // About one cell for each half dot.
    const ch = clamp(Math.round(r.height / 2.4), 60, 200), cw = clamp(Math.round(ch * r.width / r.height), 60, 320);
    if (!sim || cw !== w || ch !== h) {
      w = cw; h = ch;
      sim = wasmFluid(w, h) || plainFluid(w, h);
      for (let i = 0; i < 40; i++) sim.step(33, at.x, at.y, 0, at.level);
    }
    return true;
  }

  function frame(now) {
    timer = 0;
    if (!awake) return;
    timer = requestAnimationFrame(frame);
    // A still drop needs 30 frames a second, a drop that moves needs all of them.
    if (to.pull < 0.05 && now > slow && now - last < 30) return;
    const dt = clamp(now - last, 1, 50);
    last = now;
    step(dt);
  }

  function step(dt) {
    if (!size()) return;
    const k = 1 - Math.exp(-dt / 90), slowK = 1 - Math.exp(-dt / 420);
    at.x += (to.x - at.x) * k; at.y += (to.y - at.y) * k; at.pull += (to.pull - at.pull) * k;
    at.level += (to.level - at.level) * slowK;
    try { sim.step(dt, at.x, at.y, at.pull, at.level); }
    catch { sim = plainFluid(w, h); return; }
    draw(ctx, image, sim.cells(), w, h, screen, period);
  }

  // One still picture, for people who want no motion.
  function still() {
    Object.assign(at, to, { pull: 0 });
    if (!size()) return;
    for (let i = 0; i < 30; i++) sim.step(33, 0.5, 0.5, 0, at.level);
    draw(ctx, image, sim.cells(), w, h, screen, period);
  }

  function wake() {
    awake = !document.hidden && canvas.isConnected && !calmMotion.matches;
    if (calmMotion.matches) requestAnimationFrame(still);
    else if (awake && !timer) { last = performance.now() - 16; timer = requestAnimationFrame(frame); }
  }
  document.addEventListener("visibilitychange", wake);
  calmMotion.addEventListener("change", wake);
  new ResizeObserver(wake).observe(canvas);
  wasmReady.then((ok) => { if (ok) { sim = null; wake(); } });
  wake();

  return {
    level(v) { if (Math.abs(v - to.level) > 0.001) { to.level = clamp(v, 0, 1); if (calmMotion.matches) wake(); } },
    pull(x, y, amount) { to.x = clamp(x, 0, 1); to.y = clamp(y, 0, 1); to.pull = amount; },
    rest() { to.pull = 0; },
    splash(x = 0.5, y = 0.5, force = 1) { slow = performance.now() + 1500; if (sim && !calmMotion.matches) try { sim.splash(x, y, force); } catch {} },
    // Move the same drop to another place on the page.
    house(parent) { if (canvas.parentNode !== parent) { parent.append(canvas); wake(); } },
  };
}

// A 45 degree dot screen: one threshold for each pixel of a tile.
function makeScreen(p) {
  const t = new Float32Array(p * p), k = (Math.PI * 2) / p;
  for (let y = 0; y < p; y++) for (let x = 0; x < p; x++)
    t[y * p + x] = 0.5 - 0.25 * (Math.cos((x + y) * k) + Math.cos((x - y) * k));
  return t;
}

// Lift the middle tones, so the blood is rich and the glass stays thin.
const TONE = Float32Array.from({ length: 256 }, (_, i) => 1.1 * (i / 255) ** 0.8);
const INK = new Uint32Array(256); // #dc1f3a, little endian ABGR
for (let a = 0; a < 256; a++) INK[a] = ((a << 24) | (0x3a << 16) | (0x1f << 8) | 0xdc) >>> 0;

function draw(ctx, image, cells, w, h, screen, p) {
  const W = image.width, H = image.height, out = new Uint32Array(image.data.buffer);
  const row = new Float32Array(w + 1), sharp = p * 0.55;
  out.fill(0);
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + 0.5) * h / H - 0.5, 0, h - 1.001), y0 = fy | 0, ty = fy - y0;
    let any = false;
    for (let x = 0; x < w; x++) {
      const v = cells[y0 * w + x] * (1 - ty) + cells[(y0 + 1) * w + x] * ty;
      row[x] = TONE[v | 0]; if (v > 5) any = true;
    }
    if (!any) continue;
    row[w] = row[w - 1];
    const line = (y % p) * p, base = y * W, dx = w / W;
    for (let x = 0, fx = 0; x < W; x++, fx += dx) {
      const i = fx | 0, b = row[i] + (row[i + 1] - row[i]) * (fx - i);
      if (b < 0.02) continue;
      const v = (b - screen[line + (x % p)]) * sharp + 0.5;
      if (v > 0) out[base + x] = INK[v >= 1 ? 255 : (v * 255) | 0];
    }
  }
  ctx.putImageData(image, 0, 0);
}

function wasmFluid(w, h) {
  const e = wasm();
  if (!e) return null;
  try {
    e.fluid_init(w, h, 7);
    return {
      step: (dt, x, y, pull, level) => e.fluid_step(dt, x, y, pull, level),
      splash: (x, y, f) => e.fluid_splash(x, y, f),
      cells: () => new Uint8Array(e.memory.buffer, e.fluid_ptr() >>> 0, w * h),
    };
  } catch { return null; }
}

// Stand-in. A round-bottomed drop with waves inside and small drops around it.
function plainFluid(w, h) {
  const px = new Uint8Array(w * h), aspect = w / h;
  let t = 0, hit = 0, lx = 0, ly = 0, pull = 0, tilt = 0, swing = 0;
  const bits = [];
  return {
    cells: () => px,
    splash(x, y, f) {
      hit = Math.min(1.4, hit + f);
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI * (0.1 + 0.8 * Math.random()), v = (0.35 + Math.random() * 0.75) * f;
        bits.push({ x: (x - 0.5) * aspect, y: y - 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0.008 + Math.random() * 0.02 });
      }
      if (bits.length > 48) bits.splice(0, bits.length - 48);
    },
    step(dt, mx, my, p, level) {
      const s = dt / 1000; t += s; hit *= Math.exp(-s * 2.2); pull = p;
      const nx = (mx - 0.5) * aspect, ny = my - 0.5;
      swing += (-tilt * 40 + (nx - lx) * 30 * p) * s; swing *= Math.exp(-s * 1.6); tilt += swing * s;
      lx = nx; ly = ny;
      for (const b of bits) { b.vy += 1.5 * s; b.x += b.vx * s; b.y += b.vy * s; }
      for (let i = bits.length; i--;) if (bits[i].y > 0.6) bits.splice(i, 1);

      const breath = 1 + 0.018 * Math.sin(t * 1.7) + 0.05 * hit * Math.sin(t * 19);
      const R = 0.235 * breath, tip = 0.42 * (2 - breath), r2 = 0.022, cy0 = 0.17;
      const b = (R - r2) / tip, a = Math.sqrt(1 - b * b);
      const top = cy0 - tip - r2, bottom = cy0 + R, surface = bottom - (bottom - top) * clamp(0.1 + level * 0.8, 0, 1);
      // The arm that reaches for the pointer.
      const d0 = Math.hypot(lx, ly - 0.1) || 1, reach = Math.min(d0, 0.62) * pull, ax = lx / d0, ay = (ly - 0.1) / d0;
      const ex = ax * reach, ey = 0.1 + ay * reach, er = 0.05 * pull;
      for (let y = 0, i = 0; y < h; y++) {
        const v = (y + 0.5) / h - 0.5;
        for (let x = 0; x < w; x++, i++) {
          let u = ((x + 0.5) / w - 0.5) * aspect;
          const sway = u - tilt * 0.12 * (cy0 - v) - 0.006 * Math.sin(v * 9 + t * 2.1);
          const qx = Math.abs(sway), qy = cy0 - v, k = -b * qx + a * qy;
          let d = k < 0 ? Math.hypot(qx, qy) - R : k > a * tip ? Math.hypot(qx, qy - tip) - r2 : qx * a + qy * b - R;
          if (er > 0.004) {
            const f = clamp((u * ex + (v - 0.1) * (ey - 0.1)) / (reach * reach || 1), 0, 1);
            const e = Math.hypot(u - ex * f, v - 0.1 - (ey - 0.1) * f) - er * (1.25 - 0.55 * f + 0.4 * f * f);
            d = soft(d, e, 0.09);
          }
          for (const c of bits) if (Math.abs(u - c.x) < 0.09 && Math.abs(v - c.y) < 0.09) d = soft(d, Math.hypot(u - c.x, v - c.y) - c.r, 0.03);
          if (d > 0.012) { px[i] = 0; continue; }
          const edge = clamp(0.5 - d * 80, 0, 1);
          const wave = surface + 0.008 * Math.sin(u * 22 + t * 2.4) + 0.006 * Math.sin(u * 37 - t * 3.1) + 0.03 * hit * Math.sin(u * 30 - t * 16) + tilt * u * 0.8;
          const full = clamp((v - wave) * 60 + 0.5, 0, 1);
          // Light from the upper left, a thin bright rim, dark glass above the blood.
          const nxl = clamp(sway / R, -1, 1), lit = 0.86 - 0.3 * nxl + 0.16 * clamp((cy0 - v) / R, -1, 1);
          const rim = clamp(1 + d * 55, 0, 1);
          const glass = 0.1 + 0.1 * (1 - nxl) * 0.5 + 0.55 * rim * rim;
          const blood = 0.72 * clamp(lit + 0.35 * clamp(1 - Math.abs(v - wave) * 55, 0, 1), 0, 1);
          px[i] = 255 * edge * (glass * (1 - full) + blood * full);
        }
      }
    },
  };
}
const soft = (a, b, k) => { const q = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * q - k * q * (1 - q); };
