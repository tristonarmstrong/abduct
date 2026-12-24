// The UFO: a pilot with springs, and a list of small trips. A trip is a generator; each yield waits until its test is true.
import { Spring, clamp, near, rand, ease, mul, shift, scale, turn, at } from "./move.js";
import { play, TAKE, WHOOSH, BLUB, FAIL } from "./sfx.js";

const MID = [150, 105], MOUTH = [150, 160];

export class Ufo {
  constructor() {
    this.x = -200; this.y = 100; this.vx = this.vy = 0; this.w = 190; this.wide = new Spring(190, 90, 14); this.home = { x: 0, y: 0, w: 190 }; this.fade = 1;
    this.bank = new Spring(0, 90, 11); this.gulp = new Spring(0, 240, 12); this.legs = new Spring(0, 90, 13); this.beam = 0; this.beamT = 0; this.aim = null; this.foot = 60;
    this.power = 1; this.powerT = 1; this.alarm = 0; this.t = rand(0, 20); this.drift = this.t; this.park = null; this.trips = []; this.trip = null; this.goal = null; this.item = null; this.drag = null; this.prize = null; this.light = .42; this.asleep = false; this.nose = null; this.speed = 0; this.rests = false; this.restT = 0;
  }
  get busy() { return !!(this.trip || this.trips.length); }
  send(make) { this.trips.push(make); }
  mouth() { return at(this.m || [1, 0, 0, 1, this.x, this.y], ...MOUTH); }
  hit(x, y) { const k = this.w / 281; return ((x - this.x) / (150 * k)) ** 2 + ((y - this.y) / (78 * k)) ** 2 < 1; }

  // ---- parts of a trip
  fly(goal, close = 16) { this.goal = goal; const d = this.dist(); if (d > 220) play(WHOOSH, { x: this.x, loud: clamp(d / 900, .4, 1) }); const limit = this.t + 2.6; return () => this.dist() < close || this.t > limit; }
  dist() { const g = this.goal && this.goal(); return g ? Math.hypot(g.x - this.x, g.y - this.y) : 0; }
  wait(s) { const until = this.t + s; return () => this.t > until; }
  shine(aim, foot = 60) { this.aim = aim; this.foot = foot; this.beamT = 1; }
  dark() { this.beamT = 0; }

  // The link is on the page at (x, y). `answer` becomes the job, or false.
  grab(item, state, deliver) {
    this.item = item; const self = this;
    this.send(function* () {
      const above = () => ({ x: item.x, y: Math.max(self.w * .3, item.y - self.w * .78) });
      item.mode = "held"; self.item = item;      // the link before this one is gone now
      yield self.fly(above, 34);
      self.shine(() => [item.x, item.y + item.h * .75], self.w * .34);
      item.glow = .25;
      // While the user chooses, it can hold the link for a long time: then the stage needs only a few frames.
      yield (dt) => { self.rests = !state.done && !!item.goal && self.speed < .07 && !item.fast; self.restT = item.goal ? self.restT + dt : 0; if (state.done) { self.rests = false; self.restT = 0; } return state.done; };
      if (!state.ok) {
        self.alarm = 1; self.bank.v += 5; play(FAIL, { x: self.x, loud: .55 });
        item.mode = "fall"; item.vy = -90; item.vx = rand(-60, 60); item.vr = rand(-5, 5);
        self.dark(); yield self.wait(.8); if (self.item === item) self.item = null; self.goal = null; return;
      }
      if (state.ok.into) {
        // Into the pod that the user chose. The UFO is above it before the link goes down.
        const limit = self.t + 1.4; yield () => self.t > limit || (self.speed < .12 && Math.hypot(item.x - item.goal().x, item.y - item.goal().y) < 14);
        play(TAKE, { x: self.x }); item.from = null; item.v = 0; item.to = state.ok.into; item.mode = "land";
        yield () => item.mode === "gone";
        self.item = null; self.dark(); state.ok.in(); yield self.wait(.3); self.goal = null; return;
      }
      item.mode = "rise"; item.v = 0; play(TAKE, { x: self.x });
      yield () => item.mode === "gone";
      self.gulp.v += 5.5; self.item = null; self.dark();
      yield self.wait(.22);
      if (deliver) yield* deliver(state.ok);
      self.goal = null;
    });
  }

  step(dt, env, calm) {
    const t = (this.t += dt), d_ = (this.drift += dt * (this.busy ? 1 : env.tempo || 1)), g0 = this.home, size = this.park && !this.busy && !this.drag ? Math.max(Math.min(84, g0.w), g0.w * .74) : g0.w; this.wide.to(size).step(dt); if (calm) this.wide.set(size); this.w = this.wide.x;
    // Trips wait while the user holds a link over the window.
    if (!this.trip && this.trips.length && !this.drag) { this.trip = this.trips.shift()(); this.test = null; }
    if (this.trip && (!this.test || this.test(dt))) { const n = this.trip.next(); if (n.done) { this.trip = null; this.test = null; } else this.test = n.value; }
    if (!this.trip && !this.trips.length && !this.drag) { this.goal = null; if (!this.item) this.beamT = 0; }

    const p = env.pointer, rest = this.asleep && !this.busy && !this.drag, scan = this.park && !rest && !this.busy && !this.drag && !this.item;
    let gx, gy, k = 26, c = 8.4;
    if (this.drag) { gx = this.drag.x; gy = Math.max(this.w * .3, this.drag.y - this.w * .80); k = 60; c = 12; this.shine(() => [this.drag ? this.drag.x : this.x, this.drag ? this.drag.y + 26 : this.y + 200], this.w * .36); this.dragged = true; }
    else if (this.goal) { const g = this.goal(); gx = g.x; gy = g.y; k = 34; c = 10; }
    else if (rest) { gx = env.bed.x; gy = env.bed.y - (this.w / 281) * 90; k = 9; c = 6.4; }
    else if (scan) {
      // It parks above the pod and looks inside with a soft light that goes from side to side.
      const a = this.park(), sweep = Math.sin(d_ * .8);
      gx = a.x + Math.sin(d_ * .37) * 3; gy = a.y - a.h - this.w * .34 + Math.sin(d_ * .87) * 3; k = 17; c = 7;
      const there = Math.hypot(gx - this.x, gy - this.y) < 26;
      this.aim = () => { const b = this.park ? this.park() : a; return [b.x + sweep * b.w * .27, b.y - 3]; }; this.foot = a.w * .17; this.beamT = there || calm ? this.light : 0;
    } else {
      gx = g0.x + Math.sin(d_ * .53) * g0.w * .10 + Math.sin(d_ * .21) * g0.w * .06; gy = g0.y + Math.sin(d_ * .87) * g0.w * .055 + Math.cos(d_ * .37) * g0.w * .03;
      if (this.prize && !this.item) { this.aim = () => { const [mx, my] = this.mouth(); return [mx, my + this.w * .62]; }; this.foot = this.w * .24; this.beamT = .5; }
      if (this.nose) { const [nx, ny] = this.nose(); gx += clamp(nx - gx, -50, 50); gy += clamp(ny - gy, -24, 24); }
      // A game: it gives way to the pointer, but never far. The user can always catch it.
      if (p && p.still < 3) { const dx = this.x - p.x, dy = this.y - p.y, d = Math.hypot(dx, dy), r = this.w * .85; if (d < r && d > 1 && !env.wants) { const f = (1 - d / r) * this.w * .42; gx += (dx / d) * f; gy += (dy / d) * f * .8; } }
      k = 15; c = 5.4;
    }
    if (calm) { this.x = gx; this.y = gy; this.vx = this.vy = 0; }
    else {
      let n = Math.max(1, Math.ceil(dt / .008)); const h = dt / n;
      while (n--) { this.vx += (k * (gx - this.x) - c * this.vx) * h; this.vy += (k * (gy - this.y) - c * this.vy) * h; this.x += this.vx * h; this.y += this.vy * h; }
    }
    this.speed = near(this.speed, clamp(Math.hypot(this.vx, this.vy) / 1100), dt, .08);
    this.bank.to(calm ? 0 : clamp(this.vx * .00075 + (gx - this.x) * .0006, -.42, .42) + (rest ? 0 : Math.sin(d_ * .8) * .025));
    this.legs.to(rest || calm && this.asleep ? 1 : 0); this.gulp.step(dt);
    if (calm) { this.bank.set(0); this.legs.set(this.legs.t); this.gulp.set(0); } else { this.bank.step(dt); this.legs.step(dt); }
    this.power = near(this.power, rest ? .16 : 1 + this.speed * .5, dt, .5); this.alarm = Math.max(0, this.alarm - dt * 1.3);
    this.beam = calm ? this.beamT : near(this.beam, this.beamT, dt, this.beamT ? .10 : .07); if (this.beam < .004) this.beam = 0;

    const s = this.w / 281, gu = clamp(this.gulp.x, -.2, .3);
    this.m = mul(mul(shift(this.x, this.y), turn(this.bank.x)), mul(scale(s * (1 + gu * .5), s * (1 - gu) * (1 - clamp(this.vy * .00012, -.08, .08))), shift(-MID[0], -MID[1])));
    if (this.item) this.carry(this.item, dt, calm); else if (this.prize) this.carry(this.prize, dt, calm);
    const [mx, my] = this.mouth(), aim = this.aim ? this.aim() : [mx, my + 200];
    const slow = scan || (this.prize && !this.item && !this.busy && !this.drag);
    this.scan = slow ? this.beam : 0;
    return {
      m: this.m, legsM: mul(this.m, shift(0, -34 * (1 - clamp(this.legs.x, 0, 1.1)))), time: t, power: this.power, alarm: this.alarm, fade: this.fade,
      beam: this.beam > 0 ? { x: mx, y: my - 6 * s, tx: aim[0], ty: Math.max(aim[1], my + (scan ? 14 : 40)), power: this.beam * .95, mouth: this.w * .11, foot: this.foot, time: slow ? d_ * .45 : t } : null, mouth: [mx, my],
    };
  }

  // The link as an object: it floats, rises and spins, or falls.
  carry(i, dt, calm) {
    const [mx, my] = this.mouth();
    i.t = (i.t || 0) + dt;
    if (i.mode === "held" && i.goal) {
      // It waits for the choice: large, almost still, so the user can read it. Or it is in the hand of the user.
      const g = i.goal(), s = i.fast ? .035 : .17, on = i.fast ? 1.06 : 1, q = clamp(this.w / 190, .7, 1.1) * on, face = Math.round(i.spin / Math.PI) * Math.PI;
      if (calm) { i.x = g.x; i.y = g.y; i.w = 126 * q; i.spin = face; i.rot = 0; i.fade = 1; }
      else { const x = i.x; i.x = near(i.x, g.x, dt, s); i.y = near(i.y, g.y + Math.sin(i.t * 1.6) * 4, dt, s); i.w = near(i.w, 126 * q, dt, .16); i.spin = near(i.spin, face + (i.fast ? 0 : Math.sin(i.t * .9) * .22), dt, .14); i.rot = near(i.rot, i.fast ? clamp((i.x - x) / dt * .0005, -.4, .4) : Math.sin(i.t * 1.1) * .05, dt, .1); i.fade = Math.min(1, i.fade + dt * 6); }
      i.h = i.w * 2 / 3;
    }
    else if (i.mode === "held") { i.spin += dt * (1.1 + this.beam * 1.6); i.rot = Math.sin(i.t * 1.7) * .10; i.y += Math.sin(i.t * 3) * dt * 9; i.fade = Math.min(1, i.fade + dt * 6); }
    else if (i.mode === "rise") {
      i.v += dt * (calm ? 9 : 2.0); i.from = i.from || { x: i.x, y: i.y, w: i.w, h: i.h };
      const q = clamp(i.v * i.v * .82), e = q; i.spin += dt * (4 + 20 * q); i.rot = Math.sin(i.t * 2) * .1 * (1 - q);
      const swirl = Math.sin(q * 9) * 22 * (1 - q) * q; i.x = i.from.x + (mx - i.from.x) * ease(e) + swirl; i.y = i.from.y + (my - 4 - i.from.y) * e;
      const z = 1 - .84 * e; i.w = i.from.w * z; i.h = i.from.h * z; i.glow = .25 + .75 * e;
      if (q >= 1) { i.mode = "gone"; i.fade = 0; }
    } else if (i.mode === "fall") { i.vy += dt * 1500; i.x += i.vx * dt; i.y += i.vy * dt; i.rot += i.vr * dt; i.glow = 0; i.fade = Math.max(0, i.fade - dt * 1.3); }
    else if (i.mode === "carried") { i.x = near(i.x, mx, dt, .07); i.y = near(i.y, my + this.w * .30, dt, .07); i.rot = near(i.rot, -this.vx * .0006, dt, .1); i.spin += dt * 1.5; i.fade = Math.min(1, i.fade + dt * 5); }
    else if (i.mode === "prize") {
      // It hangs in the beam and turns a little from side to side.
      const q = this.w / 190, x = mx + Math.sin(i.t * .5) * 3, y = my + this.w * .40; i.w = near(i.w, 96 * q, dt, .3); i.h = i.w * 2 / 3; i.x = calm ? mx : near(i.x, x, dt, .16); i.y = calm ? y : near(i.y, y, dt, .16);
      i.rot = calm ? 0 : Math.sin(i.t * .7) * .05; i.spin = calm ? 0 : Math.sin(i.t * .45) * .35; i.fade = calm ? 1 : Math.min(1, i.fade + dt * 4);
    }
    else if (i.mode === "land") { i.v += dt * 1.7; const q = ease(i.v); i.from = i.from || { x: i.x, y: i.y, w: i.w, h: i.h, r: i.rot, s: i.spin }; const [ax, ay] = i.to(); i.x = i.from.x + (ax - i.from.x) * q; i.y = i.from.y + (ay - i.from.y) * q; const z = 1 - .62 * q; i.w = i.from.w * z; i.h = i.from.h * z; i.rot = i.from.r * (1 - q); i.spin = i.from.s + (Math.round(i.from.s / (2 * Math.PI)) * 2 * Math.PI - i.from.s) * q; i.fade = 1 - ease((i.v - .8) / .35); if (i.v > 1.15) i.mode = "gone"; }
  }
}
export { BLUB };
