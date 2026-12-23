// The alien: what he feels, and how that moves him. Lengths are pixels of the source picture.
import { Spring, clamp, mix, near, rand, ease, mul, shift, scale, turn, at } from "./move.js";
import { play, CHIRP, SLEEP } from "./sfx.js";

const HEAD = [535, 330], NECK = [592, 482], TIP_L = [324, 160], TIP_R = [612, 83], ROOT_L = [416, 238], ROOT_R = [572, 186];
export const TALL = 905, SEAT = [525, 962];

export class Alien {
  constructor() {
    this.mood = "idle"; this.x = this.y = 0; this.h = 400; this.fade = 1;
    this.gx = new Spring(0, 210, 25); this.gy = new Spring(0, 210, 25);          // eyes: fast
    this.hx = new Spring(0, 46, 11); this.hy = new Spring(0, 46, 11);            // head: slow, a little late
    this.tilt = new Spring(0, 40, 9); this.drop = new Spring(0, 40, 10);
    this.aL = new Spring(0, 95, 5.2); this.aR = new Spring(0, 110, 5.6);         // antennae: loose
    this.squash = new Spring(0, 260, 14); this.lean = new Spring(0, 90, 11);
    this.f = [new Spring(0, 520, 26), new Spring(0, 520, 26), new Spring(0, 520, 26)]; this.slide = new Spring(0, 60, 12);
    this.lid = new Spring(0, 120, 20); this.low = new Spring(0, 140, 20); this.brow = new Spring(0, 120, 14); this.sad = new Spring(0, 60, 14); this.smile = new Spring(0, 120, 14); this.wide = new Spring(0, 70, 12);
    this.t = rand(0, 9); this.breathT = 0; this.key = 0; this.screen = .3; this.tips = 0; this.tint = [.45, .95, .75]; this.happy = 0;
    this.blinkAt = 2; this.blinkT = -1; this.blinkLen = .23; this.lookAt = null; this.lookUntil = 0; this.wander = [0, 0]; this.wanderAt = 0;
    this.hop = -1; this.hops = 0; this.pokes = []; this.giggle = 0; this.start = 0; this.oldHead = 0; this.finger = 0; this.breaths = 0; this.watchAt = 0; this.gazeUp = true;
    this.m = this.headM = [1, 0, 0, 1, 0, 0];
  }

  feel(mood) {
    if (mood === this.mood) return;
    const was = this.mood; this.mood = mood;
    if (mood === "ask") { this.start = .5; this.aL.v -= 3; this.aR.v += 3; this.blinkT = 0; }
    if (mood === "watch") this.watchAt = 0;
    if (was === "sleep") { this.start = .4; this.blinkAt = this.t + .5; }
    if (mood === "sleep") { this.breaths = 0; this.blinkT = -1; }
  }
  // One real step of the agent is one key.
  press(strong = 1) {
    const f = this.f[this.finger = (this.finger + 1 + (Math.random() < .3 ? 1 : 0)) % 3];
    f.v -= 210 * strong; if (strong >= 1) this.key = 1; else this.key = Math.max(this.key, .25 * strong);
    this.slide.t = rand(-4, 4); this.tilt.v += rand(-.02, .02) * strong;
  }
  see(x, y, s = 1) { this.lookAt = [x, y]; this.lookUntil = this.t + s; }
  // A small yes.
  nod() { this.drop.v += 95; this.squash.v += .5; this.start = Math.max(this.start, .25); }
  cheer() { this.hop = 0; this.hops = 3; this.giggle = Math.max(this.giggle, 1.7); }
  jolt(s = 1) { this.start = Math.max(this.start, .35 * s); this.aL.v -= 2.4 * s; this.aR.v += 2.4 * s; }

  poke(x) {
    this.pokes = this.pokes.filter((p) => this.t - p < 2.6); this.pokes.push(this.t);
    const n = this.pokes.length, dir = Math.sign(this.x - x) || 1;
    this.squash.v += 1.5; this.lean.v += dir * .55; this.aL.v += rand(-4, -2); this.aR.v += rand(2, 4);
    if (n >= 4) { this.giggle = 1.5; play(CHIRP, { x: this.x, variant: 4 + (n % 4) + 8 * (n % 3), loud: .9 }); }
    else { this.start = .4; this.wide.v += .6; play(CHIRP, { x: this.x, variant: n % 4 }); }
  }
  hit(x, y) {
    const s = this.h / TALL, l = [(x - this.x) / s + SEAT[0], (y - this.y) / s + SEAT[1]];
    return (((l[0] - 535) / 190) ** 2 + ((l[1] - 330) / 165) ** 2 < 1) || (l[0] > 230 && l[0] < 810 && l[1] > 560 && l[1] < 955) || (l[0] > 440 && l[0] < 790 && l[1] > 440 && l[1] < 600);
  }

  // Does something move that needs a smooth picture? A slow breath does not.
  get lively() {
    return this.blinkT >= 0 || this.start > 0 || this.giggle > 0 || this.hop >= 0 || this.key > .12 || Math.abs(this.gx.v) + Math.abs(this.gy.v) > 12 || Math.abs(this.hx.v) + Math.abs(this.hy.v) > .12
      || Math.abs(this.aL.v) + Math.abs(this.aR.v) > .22 || Math.abs(this.lid.v) > .12 || Math.abs(this.squash.v) > .05 || Math.abs(this.f[0].v) + Math.abs(this.f[1].v) + Math.abs(this.f[2].v) > 8;
  }

  // env: pointer {x, y, vx, vy, still}, spots [[x, y, radius, strength, colour]]
  step(dt, env, calm) {
    const t = (this.t += dt), long = dt, s = this.h / TALL, mood = this.mood, sleep = mood === "sleep", fun = this.giggle > 0;
    this.giggle = Math.max(0, this.giggle - dt); this.start = Math.max(0, this.start - dt);

    // ---- where he looks, as a direction -1..1
    const [hx, hy] = at(this.headM, ...HEAD), far = this.h * .62, p = env.pointer;
    const to = (x, y) => { const dx = (x - hx) / far, dy = (y - hy) / far, l = Math.hypot(dx, dy) || 1, k = Math.min(1, l) / l; return [dx * k, dy * k]; };
    let g = [0, 0]; const was_ = this.wanderAt;
    if (this.lookAt && t < this.lookUntil) g = to(...this.lookAt);
    else if (mood === "ask") { g = p && p.still < 1.2 ? to(p.x, p.y).map((v) => v * .45) : [0, 0]; }
    else if (mood === "work" && !(p && p.still < .8 && Math.hypot(p.x - hx, p.y - hy) < this.h * .8)) {
      if (t > this.wanderAt) { this.wanderAt = t + rand(1.2, 3.4); this.wander = Math.random() < .12 ? [rand(-.2, .3), rand(-.3, .1)] : [rand(-.62, -.42), rand(.55, .85)]; }
      g = this.wander;
    } else if (p && p.still < 5) g = to(p.x, p.y);
    else {
      if (t > this.wanderAt) { this.wanderAt = t + (env.slow ? rand(7, 14) : rand(1.4, 4.2)); this.wander = Math.random() < .35 ? [0, 0] : [rand(-.9, .9), rand(-.5, .5)]; }
      g = this.wander;
    }
    // Watching: he sits back, and looks up at the UFO or at nothing.
    if (mood === "watch" && !(this.lookAt && t < this.lookUntil) && !(p && p.still < 2.5)) {
      if (t > this.watchAt) { this.watchAt = t + (env.slow ? rand(6, 12) : rand(3, 7)); this.gazeUp = Math.random() < .7; }
      g = this.gazeUp ? to(...env.ufo).map((v) => v * .8) : [.12, .22];
    }
    if (calm) g = mood === "work" ? [-.5, .7] : [0, 0];
    if (sleep) g = [-.1, .7];
    // After a long rest, a new look starts with a short step, so the eyes glide and do not jump.
    if (dt > .05 && (this.wanderAt !== was_ || Math.abs(g[0] * 20 - this.gx.t) + Math.abs(g[1] * 14.5 - this.gy.t) > 3)) dt = .016;
    this.gx.to(g[0] * 20); this.gy.to(g[1] * 14.5); this.hx.to(g[0]); this.hy.to(g[1]);

    // ---- the face
    let lid = .0, low = 0, brow = 0, sad = 0, smile = 0, wide = 0, tilt = 0, drop = 0, hangL = 0, hangR = 0, tips = 0, screen = .28;
    if (mood === "work") { lid = .15; brow = -1; screen = .85; }
    if (mood === "watch") { lid = .17; smile = 2; tilt = -.025; drop = 3; hangL = -.10; hangR = .09; screen = .2; }
    if (mood === "ask") { brow = 5; wide = .035; tips = .75 + .6 * Math.sin(t * 4.4); tilt = .045; hangL = .10; hangR = -.10; screen = .2; smile = 1; }
    if (mood === "failed") { lid = .34; sad = 7; smile = -12; hangL = -.85; hangR = .80; drop = 9; tilt = -.03; screen = .15; }
    if (mood === "done") { smile = 3; low = .20; tips = .35; brow = 3; }
    if (sleep) { lid = 1; drop = 15; tilt = -.055; hangL = -.42; hangR = .36; screen = .05; smile = 1; }
    if (this.start > 0) { brow = 9; wide = -.10; lid = 0; low = 0; }
    if (fun) { lid = 1; smile = 7; brow = 6; }
    this.lid.to(lid); this.low.to(low); this.brow.to(brow); this.sad.to(sad); this.smile.to(smile); this.wide.to(wide);
    this.tilt.to(tilt + g[0] * .055 + (fun ? Math.sin(t * 24) * .025 : 0)); this.drop.to(drop + g[1] * 4);
    if (mood === "work" && !calm) this.tilt.t += Math.sin(t * .7) * .012;
    const all = [this.gx, this.gy, this.hx, this.hy, this.lid, this.low, this.brow, this.sad, this.smile, this.wide, this.tilt, this.drop, this.slide];
    if (calm) for (const q of all) q.set(q.t); else for (const q of all) q.step(dt);
    this.tips = near(this.tips, Math.max(0, tips), dt, .12);
    this.screen = near(this.screen, screen, dt, .4); this.key *= Math.exp(-dt / .22); this.happy = near(this.happy, mood === "done" || fun ? 1 : 0, dt, .3);

    // ---- blink
    let blink = 0;
    if (!sleep && !calm) {
      if (this.blinkT < 0 && t > this.blinkAt) { this.blinkT = 0; this.blinkLen = (mood === "idle" || mood === "watch") && Math.random() < .3 ? .42 : .21; }
      if (this.blinkT >= 0) {
        this.blinkT += Math.min(dt, .034); const q = this.blinkT / this.blinkLen;
        blink = q < .36 ? ease(q / .36) : q < .48 ? 1 : 1 - ease((q - .48) / .52);
        if (q >= 1) { this.blinkT = -1; blink = 0; this.blinkAt = t + (Math.random() < .16 ? .12 : env.slow ? rand(4, 9) : rand(2.2, 6)); }
      }
    }
    const lidNow = clamp(Math.max(this.lid.x, blink), 0, 1), lowNow = clamp(Math.max(this.low.x, lidNow * .10), 0, .5);

    // ---- breath, hop, body
    const rate = sleep ? .5 : env.slow && mood !== "ask" ? .95 : mood === "watch" ? 1.15 : mood === "ask" ? 1.7 : 1.4, was = Math.sin(this.breathT); this.breathT += long * rate; const now = Math.sin(this.breathT);
    if (sleep && was < 0 && now >= 0 && ++this.breaths <= 4) play(SLEEP, { x: this.x });
    const breath = calm ? 0 : now * (sleep ? 1.7 : 1);
    let up = 0;
    if (this.hop >= 0 && !calm) {
      this.hop += dt / .42; const h = [0, 95, 58, 24][this.hops];
      up = Math.max(0, 4 * h * this.hop * (1 - this.hop));
      if (this.hop >= 1) { this.squash.v += h * .035; this.aL.v -= h * .05; this.aR.v += h * .05; this.hop = --this.hops ? 0 : -1; }
    }
    if (calm) { this.squash.set(0); this.lean.set(0); } else { this.squash.step(dt); this.lean.step(dt); }
    const sq = this.squash.x + (this.hop >= 0 ? -.03 : 0), shake = fun && !calm ? Math.sin(t * 34) * .004 : 0;
    this.m = mul(mul(shift(this.x, this.y - up * s), [1, 0, -(this.lean.x + shake), 1, 0, 0]), mul(scale(s * (1 + sq * .55), s * (1 - sq)), shift(-SEAT[0], -SEAT[1])));
    const nx = this.hx.x * 3.5, ny = this.drop.x - breath * 3.2;
    this.headM = mul(this.m, mul(shift(NECK[0] + nx, NECK[1] + ny), mul(turn(this.tilt.x), shift(-NECK[0], -NECK[1]))));

    // ---- antennae: they stay behind when the head moves
    const [tx, ty] = at(this.headM, 470, 150), head = tx / s, dv = this.oldHead ? clamp((head - this.oldHead) / Math.max(dt, .004), -900, 900) : 0;
    const sway = calm ? 0 : Math.sin(t * 1.3) * .025, push = clamp(dv - (this.oldV || 0), -260, 260);
    this.oldHead = head; this.oldV = dv;
    this.aL.to(hangL + sway); this.aR.to(hangR + sway * .8 + (mood === "work" ? .02 : 0));
    if (calm) { this.aL.set(hangL); this.aR.set(hangR); }
    else {
      this.aL.v -= push * .0055; this.aR.v -= push * .0062;
      if (mood === "ask") { const b = Math.max(0, Math.sin(t * 4.4)) ** 6 * dt * 9; this.aL.v += b; this.aR.v -= b; }
      if (p) for (const [q, tip] of [[this.aL, TIP_L], [this.aR, TIP_R]]) { const [ax, ay] = at(this.headM, ...tip), d = Math.hypot(p.x - ax, p.y - ay); if (d < 34) q.v += clamp(p.vx / s * .0016, -1.6, 1.6) * (1 - d / 40); }
      this.aL.step(dt); this.aR.step(dt);
    }
    for (const f of this.f) calm ? f.set(0) : f.step(dt);

    const inv = (x, y) => [(x - this.x) / s + SEAT[0], (y - this.y) / s + SEAT[1]];
    const sp = env.spot, spot = sp ? [...inv(sp[0], sp[1]), sp[2] / s, sp[3]] : [0, 0, 1, 0];
    const tl = at(this.headM, ...bent(TIP_L, ROOT_L, this.aL.x)), tr = at(this.headM, ...bent(TIP_R, ROOT_R, this.aR.x));
    this.tipL = tl; this.tipR = tr; this.face = at(this.headM, 545, 440); this.up = up * s;
    return (this.pose = {
      body: this.m, head: this.headM, breath, screen: this.screen * (.93 + .07 * Math.sin(t * 9.7) * Math.sin(t * 5.3)), key: this.key, happy: this.happy, fingers: this.f.map((f) => clamp(-f.x, -3, 6)), slide: this.slide.x,
      turn: [this.hx.x * 9, this.hy.x * 7], gaze: [this.gx.x, this.gy.x], lids: [lidNow, lidNow], low: lowNow, brow: this.brow.x, sad: this.sad.x, smile: this.smile.x, wide: this.wide.x,
      antL: clamp(this.aL.x, -1.1, .9), antR: clamp(this.aR.x, -.9, 1.1), tips: this.tips, tint: this.tint, spot, spotCol: [.36, .72, 1], fade: this.fade,
    });
  }
}
function bent(tip, root, a) {
  const x = tip[0] - root[0], y = tip[1] - root[1], w = 1.2 * a;
  return [root[0] + Math.cos(w) * x - Math.sin(w) * y, root[1] + Math.sin(w) * x + Math.cos(w) * y];
}
