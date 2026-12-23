// Ideas for the job page: the stages as a place, not as a log. A mock with its own data. It uses the real painter, alien, UFO and goo.
//   bun web2/dev/mock.js   then http://127.0.0.1:4778/dev/flow.html   Keys: 1 2 3, space, left, right
import { makePainter } from "../gl.js";
import { makeFlat } from "../flat.js";
import { wasmReady, goo, dust, BALLS } from "../wasm.js";
import { Alien } from "../alien.js";
import { Ufo } from "../ufo.js";
import { Spring, clamp, mix, near, ease } from "../move.js";
import { play, engine, bindMute, BLUB, PASS, FAIL, POP, CALL, DONE, PRESS } from "../sfx.js";

const $ = (id) => document.getElementById(id), TAU = Math.PI * 2;
const NAME = ["Read", "Set up", "Work", "Check", "Review", "Ship", "Watch"], WORK = 2, CHECK = 3, REVIEW = 4, WATCH = 6;
const COL = { read: "#6fcfff", run: "#ece8df", edit: "#86e3a6", pass: "#86e3a6", fail: "#ff8a80", ask: "#cba6f7" };

// ---- the job. Each step is one stay in one stage.
const JOB = [
  { s: 0, now: "Reads the issue.", t: 3.4, acts: [["read", "Reads the issue and 4 comments"], ["pass", "The issue is open, and no PR solves it"]] },
  { s: 1, now: "Sets up the box.", t: 4, acts: [["run", "Clones the repository"], ["run", "bun install"], ["pass", "The tests run on the old code"]] },
  { s: 2, now: "Looks for the cause.", t: 6.5, acts: [["read", "Searches for the CSV code"], ["read", "Reads src/export/csv.ts"], ["run", "Repeats the fault with a small file"], ["edit", "Fixes the loop in csv.ts"], ["edit", "Adds a test"]] },
  { s: 2, kind: "ask", now: "Needs an answer from you.", t: 5, acts: [["ask", "Which date format should the export use?"]] },
  { s: 2, now: "Uses your answer.", t: 3.2, acts: [["edit", "Uses ISO 8601 in csv.ts"], ["run", "Runs the new test"]] },
  { s: 3, kind: "fail", now: "One test fails.", t: 4.4, first: "Runs all tests in a clean box.", acts: [["run", "bun run test"], ["pass", "213 tests pass"], ["fail", "upload.test.ts fails: an empty last line"]] },
  { s: 2, now: "Repairs the change.", t: 5.4, acts: [["read", "Reads the failed test"], ["edit", "Keeps an empty last line"], ["run", "Runs both tests"]] },
  { s: 3, now: "Runs all tests again.", t: 3.6, acts: [["run", "bun run test"], ["pass", "214 tests pass"], ["pass", "lint passes"]] },
  { s: 4, now: "Tries to break the change.", t: 5.4, acts: [["run", "Tests a file with only one line"], ["run", "Tests Windows line ends"], ["run", "Compares old and new output"], ["pass", "Finds no problem"]] },
  { s: 5, now: "Opens the pull request.", t: 3, acts: [["run", "Pushes abduct/42-csv-last-row"], ["pass", "Draft PR #113 is open"]] },
  { s: 6, kind: "watch", now: "Watches the checks on GitHub.", t: 5.4, acts: [["pass", "ci / lint passes"], ["pass", "ci / test (ubuntu) passes"], ["pass", "ci / test (windows) passes"]] },
  { s: 6, kind: "done", now: "The pull request is ready.", t: 7, acts: [["pass", "Draft PR #113. A person must review it."]] },
];
const sim = { i: 0, t: 0, move: null, hold: false, clock: 0 };
const step = () => JOB[sim.i];
const shownActs = (k) => k < sim.i ? JOB[k].acts : k > sim.i || sim.move ? [] : JOB[k].acts.filter((_, n) => sim.t > ((n + .25) / JOB[k].acts.length) * JOB[k].t * .82);
const failed = () => step().kind === "fail" && !sim.move && sim.t > step().t * .72;
// idle, now, pass, fail, ask: the state of stage s.
function stateOf(s) {
  if (step().kind === "done") return "pass";
  const m = sim.move;
  if (m) { if (s === m.from) return m.back ? "fail" : "pass"; if (s === m.to) return "idle"; }
  else if (s === step().s) return step().kind === "ask" ? "ask" : failed() ? "fail" : "now";
  let last = null; for (let k = 0; k < sim.i; k++) if (JOB[k].s === s) last = JOB[k];
  return !last ? "idle" : s > step().s ? "idle" : last.kind === "fail" ? "fail" : "pass";
}
const rounds = (s) => { let n = 0; for (let k = 0; k <= sim.i; k++) if (JOB[k].s === s && (k === 0 || JOB[k - 1].s !== s)) n++; return sim.move && sim.move.to === s ? n - 1 : n; };
const spent = (s) => { let t = 0; for (let k = 0; k <= sim.i; k++) if (JOB[k].s === s) t += k < sim.i ? JOB[k].t : sim.move ? 0 : sim.t; return t * 9; };
const clockText = (s) => s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.floor(s)} s`;
const middle = () => sim.move ? null : step().s;

function to(i, jump) {
  const from = step().s; sim.i = (i + JOB.length) % JOB.length; sim.t = 0; said = 0; warned = false;
  const s = step(); sim.move = !jump && s.s !== from && sim.i ? { from, to: s.s, q: 0, back: s.s < from } : null;
  if (sim.move) { play(sim.move.back ? FAIL : PASS, { x: ufo.x }); if (sim.move.back) alien.jolt(1.2); else alien.nod(); }
  if (s.kind === "ask") play(CALL, { x: alien.x });
  if (s.kind === "done") { play(DONE); alien.cheer(); }
  if (jump) burst = [];
}
let said = 0, warned = false, burst = [];
function run(dt) {
  if (sim.hold) return;
  const m = sim.move;
  if (m) { m.q += dt / (idea === 3 && m.back ? .95 : 1.35); if (m.q >= 1) { sim.move = null; kick(step().s, 1); play(BLUB, { x: ufo.x }); } return; }
  sim.t += dt; const n = shownActs(sim.i).length;
  if (n > said) { said = n; alien.press(1); kick(step().s, .5); play(POP, { x: alien.x }); burst.push({ s: step().s, t: 0, kind: step().acts[n - 1][0] }); }
  if (failed() && !warned) { warned = true; kick(step().s, 1); }
  if (sim.t > step().t) to(sim.i + 1, sim.i + 1 === JOB.length);
}

// ---- the scene
const alien = new Alien(), ufo = new Ufo(), ink = $("ink"), g = ink.getContext("2d");
let paint, W = 0, H = 0, D = 1, idea = 1, last = 0, clock = 0, glowAt = 0;
const pointer = { x: 0, y: 0, vx: 0, vy: 0, still: 99, here: false };
const pods = NAME.map((_, s) => ({ s, size: new Spring(80, 90, 14), alarm: 0, need: 0, flash: 0, dim: 1, on: 0, level: 0, t: s * 7, balls: new Float32Array(BALLS * 4), x: 0, y: 0, w: 80 }));
const none = new Float32Array(BALLS * 4), blob = { x: 0, y: 0, vy: 0, squash: new Spring(0, 200, 10) };
const kick = (s, f) => { pods[s].flash = Math.max(pods[s].flash, f); goo.poke(s, .3 + Math.random() * .4, .6, f); if (idea === 3) { goo.poke(7, .5, .6, f); blob.squash.v += f * 1.2; } };
const calm = matchMedia("(prefers-reduced-motion: reduce)");

function resize() {
  W = innerWidth; H = innerHeight; D = Math.min(devicePixelRatio || 1, 2); ink.width = W * D; ink.height = H * D;
  dust.init(Math.round(clamp(W * H / 1.15e6, .5, 1.5) * 1100), W / H, 11); for (let i = 0; i < 30; i++) dust.step(33, -9, -9, 0, 0, 0, 0, 0);
}
const edge = () => Math.max(clamp(W * .046, 18, 60), (W - 1560) / 2);
const TINT = { now: [.45, .9, .6], pass: [.45, .9, .6], idle: [0, 0, 0], fail: [.9, .3, .28], ask: [.75, .6, 1] };

// One pod or one free drop of goo.
function drawGoo(p, dt, slot, st, o) {
  const f = (v, t, s = .3) => near(v, t, dt, s);
  p.alarm = f(p.alarm, st === "fail" ? 1 : 0); p.need = f(p.need, st === "ask" ? 1 : 0); p.flash *= Math.exp(-dt / .35); p.dim = f(p.dim, o.dim ?? 1); p.level = f(p.level, o.level, .35); p.t += dt * (1 + o.heat);
  const px = (pointer.x - p.x) / p.w + .5, py = (pointer.y - p.y) / p.w + 1, far = Math.hypot(Math.max(0, Math.abs(px - .5) - .5), Math.max(0, Math.abs(py - .5) - .5));
  p.on = f(p.on, pointer.here && pointer.still < 4 ? clamp(1 - far / .5) : 0, .15);
  for (let ms = dt * 1000; ms > .5; ms -= 60) goo.step(slot, Math.min(60, ms), clamp(px, .02, .98), clamp(py, .05, .95), p.on * .9, p.level, o.heat);
  const beat = st === "ask" ? .5 + .5 * Math.sin(clock * 4.4) : 0, light = (.08 + .12 * o.heat + .24 * p.flash + .16 * beat) * (p.level > .04 ? 1 : 0), col = p.alarm > .5 ? TINT.fail : p.need > .5 ? TINT.ask : TINT.now;
  paint.glow(p.x, o.air ? p.y - p.w * .45 : p.y - p.w * .06, p.w * (o.air ? 1.25 : .9), p.w * (o.air ? 1.1 : .18), col.map((v) => v * light * (o.air ? 1.5 : 1)).concat(0), 1.6);
  if (!o.air) paint.glow(p.x, p.y - 1, p.w * .52, p.w * .04, [0, 0, 0, .7], 1.1);
  p.balls.set(p.level > .03 ? goo.balls(slot) : none);
  const sq = o.squash || 0;
  paint.pod({ x: p.x, y: p.y, w: p.w, h: p.w, sx: 1 + sq, sy: 1 - sq, balls: p.balls, time: p.t, dim: p.dim, alarm: p.alarm, need: p.need, glass: o.glass, hot: clamp(o.heat * .5 + p.flash + beat * .7), lamp: [clamp(px, .02, .98), clamp(py, .05, .95)], lampOn: p.on });
}
function line(path, width, col, dash, off = 0) { g.lineWidth = width; g.strokeStyle = col; g.lineCap = "round"; g.setLineDash(dash || []); g.lineDashOffset = off; g.stroke(path); g.setLineDash([]); }
function flowOn(path, L, q, width, col, soft) { const seg = Math.min(L * .55, 190), at = mix(-seg, L, q); g.save(); g.shadowColor = soft; g.shadowBlur = 18; g.lineCap = "round"; g.lineWidth = width; g.strokeStyle = col; const a = Math.max(0, at), b = Math.min(L, at + seg); if (b - a > 1) { g.setLineDash([b - a, L * 2]); g.lineDashOffset = -a; g.stroke(path); } g.restore(); g.setLineDash([]); }

const IDEAS = {
  // ---- 1. The lab: glass pods and tubes. The goo is the job.
  1: {
    layout() {
      const ledge = H - 236, a = edge(), b = W - edge() - Math.min(H * .40, W * .24); let sum = 0;
      for (const p of pods) sum += p.size.x; const gap = Math.max(14, (b - a - sum) / (NAME.length - 1)); let x = a;
      for (const p of pods) { p.w = p.size.x; p.x = x + p.w / 2; p.y = ledge; x += p.w + gap; }
      return { ledge, alien: [W - edge() - Math.min(H * .19, W * .115), ledge + 4, Math.min(H * .42, W * .26)], ufo: { x: (a + b) / 2, y: ledge - 300, w: 170 }, park: middle() ?? (sim.move ? sim.move.to : 0) };
    },
    size: (st) => { const big = Math.min(H * .22, W * .125); return st === "now" || st === "ask" || st === "fail" ? big : big * .48; },
    label: (p, L) => [p.x, L.ledge + 88, "center"],
    paint(dt) { for (const p of pods) { const st = stateOf(p.s), here = p.s === middle(), goes = sim.move && p.s === sim.move.to; drawGoo(p, dt, p.s, st, { level: here ? .8 : goes ? .06 : st === "pass" ? .24 : 0, heat: here ? .8 : 0, glass: st === "idle" ? .55 : 1, dim: here || goes ? 1 : .75 }); } },
    ink(L) {
      const y = L.ledge - 17, m = sim.move;
      for (let i = 0; i < 6; i++) {
        const a = pods[i], b = pods[i + 1], p = new Path2D(), x0 = a.x + a.w * .5 - 1, x1 = b.x - b.w * .5 + 1; p.moveTo(x0, y); p.lineTo(x1, y);
        g.lineCap = "butt"; g.lineWidth = 17; g.strokeStyle = "rgba(232,228,218,.24)"; g.stroke(p); g.lineWidth = 14.5; g.strokeStyle = "#15151e"; g.stroke(p);
        const open = i < (m ? Math.min(m.from, m.to) : step().s), live = m && !m.back && m.from === i;
        if (open) { g.lineWidth = 9; g.strokeStyle = "rgba(75,170,112,.75)"; g.stroke(p); }
        if (live) { g.save(); g.beginPath(); g.rect(x0, y - 9, x1 - x0, 18); g.clip(); flowOn(p, x1 - x0, clamp(m.q * 1.15), 12, "#64d391", "#86e3a6"); g.restore(); }
        g.lineWidth = 2; g.strokeStyle = "rgba(255,255,255,.16)"; g.beginPath(); g.moveTo(x0 + 3, y - 4.5); g.lineTo(x1 - 3, y - 4.5); g.stroke();
      }
      // The ways back. They are always there, so the user sees that a job can go back.
      [[CHECK, 26, .14], [REVIEW, 46, 0], [WATCH, 66, -.14]].forEach(([s, d, side]) => {
        const f = pods[s], w = pods[WORK], xa = f.x, xb = w.x + side * -w.w * .9, y0 = L.ledge + 2, p = new Path2D(), r = 12, live = m && m.back && m.from === s;
        p.moveTo(xa, y0); p.arcTo(xa, y0 + d, xb, y0 + d, r); p.arcTo(xb, y0 + d, xb, y0, r); p.lineTo(xb, y0);
        const used = JOB.slice(1, sim.i + 1).some((j, k) => j.s === WORK && JOB[k].s === s), n = xa - xb + d * 2;
        line(p, 8, used ? "rgba(255,138,128,.30)" : "rgba(232,228,218,.13)"); line(p, 5.6, used ? "#2a1a1f" : "#121219");
        if (live) flowOn(p, n, clamp(m.q * 1.1), 6, "#ff8a80", "#ff8a80");
      });
    },
  },
  // ---- 2. The star chart: the stages are planets, the actions are moons.
  2: {
    at: [[.05, .60], [.19, .30], [.375, .58], [.55, .26], [.69, .60], [.82, .28], [.95, .56]],
    layout() {
      const a = edge() + 40, b = W - edge() - 40, top = 130, bot = H * .60, me = middle() ?? sim.move.to; this.cx = this.cx == null ? this.at[me][0] : near(this.cx, this.at[me][0], .016, .5);
      const z = 1.05, off = (.5 - this.cx) * W * .10;
      for (const p of pods) { p.w = p.size.x; p.cx = W / 2 + (mix(a, b, this.at[p.s][0]) - W / 2) * z + off; p.cy = mix(top, bot, this.at[p.s][1]) + Math.sin(clock * .5 + p.s * 1.9) * 4; p.x = p.cx; p.y = p.cy + p.w * .56; }
      return { ledge: null, alien: [W - edge() - Math.min(H * .18, 190), H - 76, Math.min(H * .33, 330)], ufo: { x: W * .5, y: 160, w: 150 }, park: me };
    },
    size: (st) => { const big = Math.min(H * .23, W * .13); return st === "now" || st === "ask" || st === "fail" ? big : st === "pass" ? big * .42 : big * .22; },
    label: (p) => [p.cx, p.cy + Math.max(p.w * .56, 24) + (p.s === middle() ? 30 : 4), "center"],
    paint(dt) { for (const p of pods) { const st = stateOf(p.s), here = p.s === middle(); if (st !== "idle" || p.level > .05) drawGoo(p, dt, p.s, st, { level: here ? .86 : st === "idle" ? 0 : .82, heat: here ? .7 : 0, glass: 0, air: true, dim: here ? 1 : .8 }); } },
    ink() {
      const m = sim.move;
      const curve = (a, b, bend) => { const dx = b.cx - a.cx, dy = b.cy - a.cy, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, ra = Math.max(18, a.w * .56), rb = Math.max(18, b.w * .56), p = new Path2D(), x0 = a.cx + ux * ra, y0 = a.cy + uy * ra, x1 = b.cx - ux * rb, y1 = b.cy - uy * rb; p.moveTo(x0, y0); p.quadraticCurveTo((x0 + x1) / 2 - uy * bend, (y0 + y1) / 2 + ux * bend, x1, y1); return [p, Math.hypot(x1 - x0, y1 - y0) + Math.abs(bend) * .35]; };
      for (let i = 0; i < 6; i++) {
        const [p, n] = curve(pods[i], pods[i + 1], i % 2 ? -26 : 26), done = stateOf(i) === "pass" && stateOf(i + 1) !== "idle";
        line(p, 2.2, done ? "rgba(134,227,166,.7)" : "rgba(232,228,218,.26)", done ? null : [1, 9]);
        if (m && !m.back && m.from === i) flowOn(p, n, m.q, 5, "#86e3a6", "#86e3a6");
      }
      const back = JOB.slice(1, sim.i + 1).some((j, k) => j.s === WORK && JOB[k].s === CHECK); if (back) { const [p, n] = curve(pods[CHECK], pods[WORK], -96); line(p, 2.2, "rgba(255,138,128,.6)", [7, 7]); if (m && m.back) flowOn(p, n, m.q, 6, "#ff8a80", "#ff8a80"); }
      for (const p of pods) {
        const st = stateOf(p.s), here = p.s === middle();
        if (st === "idle") { g.beginPath(); g.arc(p.cx, p.cy, 13, 0, TAU); g.lineWidth = 1.6; g.strokeStyle = "rgba(232,228,218,.42)"; g.fillStyle = "#13131b"; g.fill(); g.stroke(); continue; }
        // moons: one for each action in this stage
        const all = []; for (let k = 0; k <= sim.i; k++) if (JOB[k].s === p.s) all.push(...shownActs(k));
        const R = p.w * .5 + (here ? 26 : 9);
        if (here) { g.beginPath(); g.ellipse(p.cx, p.cy, R, R, 0, 0, TAU); g.lineWidth = 1; g.strokeStyle = "rgba(232,228,218,.16)"; g.stroke(); }
        all.forEach(([k], n) => { const a = n / Math.max(5, all.length) * TAU + clock * (here ? .22 : .07) - 1, x = p.cx + Math.cos(a) * R, y = p.cy + Math.sin(a) * R, newest = here && n === all.length - 1; g.beginPath(); g.arc(x, y, here ? newest ? 8 : 5.5 : 2.4, 0, TAU); g.fillStyle = COL[k]; g.save(); if (newest) { g.shadowColor = COL[k]; g.shadowBlur = 18; } g.fill(); g.restore(); });
      }
    },
  },
  // ---- 3. The abduction: one beam, seven rings. Up is good. A failed check lets the job fall.
  3: {
    layout() {
      const cx = W * .515, top = 128, ground = H - 104, ring = (s) => mix(ground, top + 104, s / 6);
      for (const p of pods) { p.w = p.size.x; p.x = p.cx = cx; p.y = p.cy = ring(p.s); p.rx = mix(H * .205, H * .105, p.s / 6); }
      const m = sim.move, done = step().kind === "done"; let y;
      if (m) { const a = ring(m.from), b = ring(m.to); y = m.back ? mix(a, b, Math.min(1, m.q * m.q * 1.25)) : mix(a, b, ease(m.q)); } else y = ring(step().s);
      blob.w = near(blob.w || 100, done ? Math.max(1, H * .15 * (1 - clamp(sim.t / 1.1))) : H * .15, .016, .12); if (done) y -= 100 * ease(clamp(sim.t / 1.1));
      blob.x = cx + Math.sin(clock * .9) * 5; blob.y = y + 10 + (m ? 0 : Math.sin(clock * 1.6) * 4);
      return { ledge: H - 72, alien: [W - edge() - Math.min(H * .21, W * .12), H - 70, Math.min(H * .46, W * .27)], ufo: { x: cx, y: top - 10, w: Math.min(290, H * .34) }, park: null, tall: ground };
    },
    size: () => 60,
    label: (p) => [p.cx + p.rx + 34, p.cy - 20, "left"],
    paint(dt) {
      const st = sim.move ? sim.move.back ? "fail" : "now" : stateOf(step().s), b = blob; b.squash.step(dt); b.p = b.p || { alarm: 0, need: 0, flash: 0, dim: 1, on: 0, level: .9, t: 0, balls: new Float32Array(BALLS * 4) };
      Object.assign(b.p, { x: b.x, y: b.y, w: b.w }); if (b.w > 6) drawGoo(b.p, dt, 7, st, { level: .9, heat: .7, glass: 0, air: true, squash: clamp(b.squash.x + (sim.move ? -.10 : 0), -.2, .25) });
    },
    ink(L) {
      for (const p of pods) {
        const st = stateOf(p.s), here = p.s === middle(), col = st === "fail" ? "255,138,128" : st === "ask" ? "203,166,247" : st === "idle" ? "170,205,232" : "134,227,166", ry = p.rx * .17, a = st === "idle" ? .26 : here ? 1 : .6;
        g.save(); if (here) { g.shadowColor = `rgb(${col})`; g.shadowBlur = 16 + 8 * Math.sin(clock * 3); }
        g.lineWidth = here ? 3 : 1.6; g.strokeStyle = `rgba(${col},${a * .4})`; g.beginPath(); g.ellipse(p.cx, p.cy, p.rx, ry, 0, Math.PI, TAU); g.stroke();
        g.strokeStyle = `rgba(${col},${a})`; if (st === "idle") g.setLineDash([3, 7]); g.beginPath(); g.ellipse(p.cx, p.cy, p.rx, ry, 0, 0, Math.PI); g.stroke(); g.setLineDash([]); g.restore();
        g.lineWidth = 1; g.strokeStyle = `rgba(${col},${a * .5})`; g.beginPath(); g.moveTo(p.cx + p.rx + 6, p.cy); g.lineTo(p.cx + p.rx + 34, p.cy); g.stroke();
      }
      if (rounds(WORK) > 1 || sim.move?.back) { const a = pods[CHECK], b = pods[WORK], x = a.cx - a.rx - 12, p = new Path2D(); p.moveTo(x, a.cy); p.bezierCurveTo(x - 62, a.cy, x - 70, b.cy, b.cx - b.rx - 10, b.cy); line(p, 2, "rgba(255,138,128,.65)", [6, 6]); g.fillStyle = "#ff8a80"; g.beginPath(); const ex = b.cx - b.rx - 4; g.moveTo(ex, b.cy); g.lineTo(ex - 10, b.cy - 5); g.lineTo(ex - 10, b.cy + 5); g.fill(); }
    },
  },
};

// ---- the words
const nodes = NAME.map((n, s) => { const b = document.createElement("button"); b.type = "button"; b.className = "node"; b.append(document.createElement("b"), document.createElement("span")); b.firstChild.textContent = n; b.onclick = () => { pick = pick === s ? null : s; play(PRESS); words(true); }; $("nodes").append(b); return b; });
let pick = null, key = "";
const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
function words(force) {
  const st = step(), s = st.s, m = sim.move, bad = failed() || (m && m.back);
  NAME.forEach((_, k) => { const b = nodes[k], q = stateOf(k), r = rounds(k), here = k === middle() && st.kind !== "done"; b.dataset.s = q; b.setAttribute("aria-pressed", String(pick === k)); put(b.lastChild, q === "idle" ? !r ? "" : m && m.to === k ? "again" : "failed, runs again" : q === "ask" ? "needs you" : q === "fail" ? "failed" : (here ? clockText(spent(k)) : "✓ " + clockText(spent(k))) + (r > 1 ? `, round ${r}` : "")); b.setAttribute("aria-label", `${NAME[k]}: ${q}`); });
  put($("now"), m ? m.back ? "Goes back to repair it." : `Goes to ${NAME[m.to].toLowerCase()}.` : st.first && !failed() ? st.first : st.now);
  const f = $("facts"); f.dataset.mood = bad ? "fail" : st.kind || "";
  const at = m ? m.to : s, text = `${st.kind === "done" ? "Done" : `Stage ${at + 1} of 7: ${NAME[at]}`}|${rounds(at) > 1 ? `Round ${rounds(at)}` : ""}|$0.07|+25 −3`;
  if (f.dataset.t !== text) { f.dataset.t = text; f.replaceChildren(...text.split("|").filter(Boolean).map((t, n) => { const e = document.createElement(n ? "span" : "b"); e.textContent = t; return e; })); }
  const list = pick != null ? JOB.flatMap((j, k) => j.s === pick ? shownActs(k) : []) : shownActs(sim.i).slice(-3), now = pick + "|" + list.map((a) => a[1]).join();
  if (now === key && !force) return; key = now; $("back").hidden = pick == null; $("acts").toggleAttribute("data-all", pick != null);
  const old = new Map([...$("acts").children].map((e) => [e.dataset.k, e]));
  $("acts").replaceChildren(...(list.length || pick == null ? list : [["run", `${NAME[pick]} did not start yet.`]]).map(([k, t]) => { if (old.has(t)) return old.get(t); const e = document.createElement("li"), i = document.createElement("i"); e.dataset.k = t; i.style.setProperty("--c", COL[k]); e.append(i, t); return e; }));
  $("log").replaceChildren(...JOB.flatMap((j, k) => shownActs(k).map(([kind, t]) => { const e = document.createElement("p"), b = document.createElement("b"); b.textContent = NAME[j.s].padEnd(8, "\u00a0"); e.append(b, `${kind === "fail" ? "✗ " : kind === "pass" ? "✓ " : "› "}${t}`); return e; }))); $("log").scrollTop = 1e6;
  [...$("steps").children].forEach((e, k) => e.toggleAttribute("data-on", k <= sim.i));
}

function show(n) {
  idea = n; document.body.dataset.idea = n; IDEAS[2].cx = null; ufo.trips = []; for (const b of document.querySelectorAll("#bar [data-idea]")) b.setAttribute("aria-pressed", String(+b.dataset.idea === n));
  for (const p of pods) p.size.set(IDEAS[n].size(stateOf(p.s)));
  if (n === 3) ufo.send(function* () { ufo.goal = () => ({ x: ufo.home.x + Math.sin(clock * .5) * 5, y: ufo.home.y + Math.sin(clock * .9) * 4 }); ufo.shine(() => [ufo.home.x, H - 78], H * .205); yield () => idea !== 3; });
  location.hash = n; pick = null; words(true);
}

function frame(now) {
  requestAnimationFrame(frame); const ms = last ? now - last : 16; last = now; const dt = clamp(ms / 1000, .001, .1), c = calm.matches;
  if (innerWidth !== W || innerHeight !== H) resize();
  clock += dt; pointer.still += dt; pointer.vx *= Math.exp(-dt / .12); pointer.vy *= Math.exp(-dt / .12); run(dt);
  const I = IDEAS[idea]; for (const p of pods) { p.size.to(I.size(stateOf(p.s))); c ? p.size.set(p.size.t) : p.size.step(dt); }
  const L = I.layout(), st = step(), m = sim.move;
  [alien.x, alien.y, alien.h] = L.alien; alien.feel(m && m.back || failed() ? "failed" : st.kind === "ask" ? "ask" : st.kind === "watch" ? "watch" : st.kind === "done" ? "done" : "work");
  ufo.home = L.ufo; const P = L.park != null ? pods[L.park] : null; ufo.park = P ? () => ({ x: P.x, y: P.y, w: P.w, h: P.w * (idea === 2 ? 1.12 : 1) }) : null;
  const u = ufo.step(dt, { pointer: null, bed: L.ufo, slow: false, tempo: 1 }, c);
  if (m || st.kind === "watch") { const q = idea === 3 ? [blob.x, blob.y - 40] : [ufo.x, ufo.y]; alien.see(...q, .3); }
  const pose = alien.step(dt, { slow: false, ufo: [ufo.x, ufo.y], pointer: pointer.here ? pointer : null, spot: [ufo.x, ufo.y + 40, alien.h * .5, 0] }, c);
  dust.step(Math.min(100, ms), pointer.here ? pointer.x / H : -9, pointer.here ? pointer.y / H : -9, pointer.vx / H, pointer.vy / H, u.mouth[0] / H, u.mouth[1] / H, idea === 3 ? ufo.beam * .8 : 0);
  paint.begin(W, H, Math.min(D, 1.5)); glowAt = near(glowAt, idea === 3 ? 1 : 0, dt, .3);
  const blue = .05 + .11 * glowAt; paint.room({ l1: [alien.x, alien.y - alien.h * .5, Math.max(alien.h * 1.1, W * .2), alien.h], c1: [.05, .088, .064], l2: [W * .06, 0, W * .48, H * .72], c2: [.064, .05, .082], l3: [ufo.x, ufo.y + ufo.w * .6, ufo.w * 1.3, ufo.w * 1.6], c3: [.36 * blue, .78 * blue, blue], l4: [pointer.x, pointer.y, 260, 260], c4: pointer.here ? [.012, .015, .017] : [0, 0, 0], ledge: L.ledge || 0, ledgeOn: L.ledge ? 1 : 0, time: clock });
  paint.dust(dust.data(), dust.count, H, [0, 0], idea === 2 ? 1.25 : .7, L.ledge || 1e5);
  const s = alien.h / 905; paint.glow(alien.x, alien.y - 6 * s, 370 * s, 46 * s, [0, 0, 0, .75], 1.2);
  if (alien.tips > .02) for (const t of [alien.tipL, alien.tipR]) paint.glow(t[0], t[1], 150 * s, 150 * s, [.34 * alien.tips, .62 * alien.tips, .26 * alien.tips, 0], 2.2);
  paint.alien(pose); if (u.beam && idea === 3) paint.beam(u.beam); I.paint(dt); if (u.beam && idea !== 3) paint.beam(u.beam); paint.ufo(u); paint.end();
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); I.ink(L); words();
  pods.forEach((p, k) => { const [x, y, a] = I.label(p, L), b = nodes[k]; b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${a === "center" ? " translateX(-50%)" : ""}`; });
  engine(idea === 3 ? ufo.beam * .35 : ufo.scan ? ufo.beam * .3 : 0, ufo.speed, ufo.x, !sim.hold);
}

const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
await wasmReady; const [cast, maps] = await Promise.all([picture("../assets/cast.webp"), picture("../assets/maps.png")]);
let el = $("stage"); try { paint = await makePainter(el, { cast, maps }); } catch (e) { console.warn(e.message); } if (!paint) { const n = el.cloneNode(); el.replaceWith(n); paint = makeFlat(n, { cast }); }
for (let s = 0; s < 8; s++) goo.init(s, 31 + s * 17);
JOB.forEach((j, k) => { const b = document.createElement("button"); b.type = "button"; b.title = j.now; b.setAttribute("aria-label", `Go to: ${j.now}`); b.dataset.k = j.kind || ""; b.append(document.createElement("i")); b.onclick = () => { to(k, true); words(true); }; $("steps").append(b); });
for (const b of document.querySelectorAll("#bar [data-idea]")) b.onclick = () => { play(PRESS); show(+b.dataset.idea); };
const hold = () => { sim.hold = !sim.hold; put($("hold"), sim.hold ? "Play" : "Pause"); }; $("hold").onclick = hold;
$("open-log").onclick = () => { const on = $("log").toggleAttribute("data-on"); put($("open-log"), on ? "Hide the log" : "Show the log"); }; $("back").onclick = () => { pick = null; words(true); };
bindMute($("mute"));
addEventListener("pointermove", (e) => { pointer.vx = (e.clientX - pointer.x) * 60; pointer.vy = (e.clientY - pointer.y) * 60; pointer.x = e.clientX; pointer.y = e.clientY; pointer.still = 0; pointer.here = true; }); document.addEventListener("pointerleave", () => (pointer.here = false));
addEventListener("keydown", (e) => { if ("123".includes(e.key)) show(+e.key); else if (e.key === "ArrowRight") to(sim.i + 1, true); else if (e.key === "ArrowLeft") to(sim.i - 1, true); else if (e.key === " " && e.target === document.body) { e.preventDefault(); hold(); } });
resize(); show(+location.hash.slice(1) || 1); requestAnimationFrame(frame);
window.flow = { show, to, sim, hold };
