// Springs and small matrices ([a, b, c, d, e, f], as in CSS).
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const rand = (a, b) => a + Math.random() * (b - a);
// Moves a to b, the same at every frame rate. `s` is the time in seconds to close 63%.
export const near = (a, b, dt, s) => a + (b - a) * (1 - Math.exp(-dt / s));

export class Spring {
  constructor(x = 0, k = 120, c = 14) { this.x = x; this.v = 0; this.t = x; this.k = k; this.c = c; }
  step(dt) {
    let n = Math.max(1, Math.ceil(dt / .008)); const h = dt / n;
    while (n--) { this.v += (-this.k * (this.x - this.t) - this.c * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  to(t) { this.t = t; return this; }
  set(x) { this.x = this.t = x; this.v = 0; return this; }
}

export const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const shift = (x, y) => [1, 0, 0, 1, x, y];
export const scale = (x, y = x) => [x, 0, 0, y, 0, 0];
export const turn = (r) => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
export const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
