// The stage behind the page. One loop moves everything: dust, goo, the alien, the UFO and its beam.
// The page says where things belong (empty elements with a size) and what happened. The stage does the rest.
import { makePainter } from "./gl.js";
import { makeFlat } from "./flat.js";
import { wasmReady, goo, dust, BALLS, SLOTS } from "./wasm.js";
import { Alien } from "./alien.js";
import { Ufo } from "./ufo.js";
import { Spring, clamp, mix, near, ease, at } from "./move.js";
import { play, engine, BLUB, TICK, CHIRP } from "./sfx.js";
import { calmMotion } from "./dom.js";
import { TRAITS, storyOf } from "./stages.js";

const el = document.getElementById("stage");
export const alien = new Alien(), ufo = new Ufo();
export const bus = new EventTarget();
let paint = null, W = innerWidth, H = innerHeight, raf = 0, last = 0, clock = 0, seen = false, stale = true;
const pointer = { x: W / 2, y: H / 2, vx: 0, vy: 0, still: 99, here: false };
const calm = () => calmMotion.matches;
const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

// ---- places. A thing follows its element at once when the page scrolls, and with a spring when the page changes.

class Place {
  constructor() { this.el = null; this.x = this.y = this.w = this.h = 0; this.ox = new Spring(0, 60, 14); this.oy = new Spring(0, 60, 14); this.ow = new Spring(0, 70, 15); this.oh = new Spring(0, 70, 15); this.new = true; this.scroll = 0; }
  measure(node, jump) {
    if (!node || !node.isConnected) return false;
    const r = node.getBoundingClientRect(); if (!r.width) return false;
    const x = r.left + r.width / 2, y = r.bottom, dx = x - this.x, dy = y - this.y, ds = scrollY - this.scroll, dw = r.width - this.w, dh = r.height - this.h;
    if (!this.new && !jump && !calm()) {
      const moved = this.el !== node || (Math.abs(dy) > .5 && Math.abs(dy + ds) > 1.5);
      if (moved || Math.abs(dx) > 1) { this.ox.x -= dx; this.oy.x -= dy; }
      if (Math.abs(dw) > 1) this.ow.x -= dw; if (Math.abs(dh) > 1) this.oh.x -= dh;
    } else for (const s of [this.ox, this.oy, this.ow, this.oh]) s.set(0);
    this.el = node; this.x = x; this.y = y; this.w = r.width; this.h = r.height; this.scroll = scrollY; this.new = false;
    return true;
  }
  step(dt) { for (const s of [this.ox, this.oy, this.ow, this.oh]) s.step(dt); }
  get at() { return { x: this.x + this.ox.x, y: this.y + this.oy.x, w: Math.max(1, this.w + this.ow.x), h: Math.max(1, this.h + this.oh.x) }; }
}
const spots = { alien: new Place(), ufo: new Place(), bed: new Place() }, nodes = {};
let over = null, crossed = false, ledge = null, ledgeY = 0, ledgeOn = 0;

// `where`: {alien, ufo, bed, ledge}, elements on the page. `jump` puts all there at once.
export function setPlaces(where, jump) { Object.assign(nodes, where); ledge = where.ledge || null; stale = true; if (jump) jumpNext = true; wake(); }
let jumpNext = true, bigger = 1;
export function moved() { stale = true; wake(true); }
// The box of the letters. The box of the elements is wider than the words.
function inkOf(lines) {
  const range = document.createRange(), box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const el of lines) {
    range.selectNodeContents(el); const r = range.getBoundingClientRect();
    if (r.width) { box.left = Math.min(box.left, r.left); box.top = Math.min(box.top, r.top); box.right = Math.max(box.right, r.right); box.bottom = Math.max(box.bottom, r.bottom); }
  }
  return box;
}

function measure() {
  stale = false; const ds = scrollY - spots.alien.scroll, aim = () => { const p = parked != null && pods.get(parked); return p && !p.lost ? p.place.y : spots.ufo.y; }, y0 = aim();
  spots.alien.measure(nodes.alien, jumpNext); spots.ufo.measure(nodes.ufo, jumpNext); if (nodes.bed) spots.bed.measure(nodes.bed, jumpNext);
  for (const p of pods.values()) if (p.node && !p.place.measure(p.node, jumpNext || p.fresh)) p.lost = true; else { p.lost = false; p.fresh = false; }
  if (ledge && ledge.isConnected) ledgeY = ledge.getBoundingClientRect().top;
  over = nodes.words && nodes.words.offsetParent ? inkOf(nodes.words.querySelectorAll("h1 > *")) : null;
  if (jumpNext) { ufo.home = homeOf(); ufo.x = ufo.home.x; ufo.y = ufo.home.y; ufo.vx = ufo.vy = 0; ufo.wide.set(ufo.home.w); }
  // The page scrolls: the UFO goes with it at once, as the pods do.
  else if (ds && Math.abs(aim() - y0 + ds) < 1.5) ufo.y -= ds;
  jumpNext = false;
}
const homeOf = () => { const p = spots.ufo.at; return { x: p.x, y: p.y - p.h / 2, w: p.w }; };

// ---- pods

const pods = new Map(), free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
class Pod {
  constructor(id) { this.id = id; this.slot = free.pop(); this.place = new Place(); this.size = new Spring(0, 120, 13); this.fall = new Spring(0, 95, 9); this.level = .08; this.heat = 0; this.t = Math.random() * 40; this.alarm = this.need = 0; this.dim = 1; this.glass = 1; this.lx = this.ly = .5; this.on = 0; this.fresh = true; this.want = {}; this.waits = false; this.full = 0; this.hold = false; this.mood = Object.fromEntries(TRAITS.map((k) => [k, 0])); this.seen = 0; this.grown = 0; this.fx = .5; this.fy = .7; this.fs = .1; this.top = .7; this.roots = [.7, .7]; this.gx = this.gy = 0; this.blink = 2 + Math.random() * 4; this.balls = new Float32Array(BALLS * 4); goo.init(this.slot, 1 + (id.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 9973)); for (let i = 0; i < 40; i++) goo.step(this.slot, 33, .5, .5, 0, this.level, 0); }
}
// list: [{id, node, level, heat, state, as}]. Pods that are not in the list shrink and go. `as`: the pod with this name can become it,
// so the pod of the home page flies into the lab and back.
export function setPods(list) {
  const keep = new Set();
  for (const w of list) {
    let p = pods.get(w.id); const was = !p && w.as && !list.some((x) => x.id === w.as) && pods.get(w.as);
    if (was && was.want) { pods.delete(was.id); was.id = w.id; pods.set(w.id, (p = was)); }
    if (!p) { if (!free.length) continue; pods.set(w.id, (p = new Pod(w.id))); p.waits = coming.has(w.id); }
    if (p.node !== w.node) { p.node = w.node; } p.want = w; keep.add(w.id);
  }
  for (const p of pods.values()) if (!keep.has(p.id)) p.want = null;
  const now = list.map((w) => w.id + w.state + w.level).join(); if (now !== podKey) { podKey = now; need = 40; }
  stale = true; wake(true);
}
let podKey = "";

// ---- the lab: glass tubes between the pods of one job, and the goo that goes through them

const TUBE = 8.5, BACK_TUBE = 4.2, GREEN = [.39, .83, .57], RED = [1, .54, .50];
let lab = null, flow = null;
// {ids: the pods in order, column, open: so many tubes have goo, back: [{from, to, used}], faint}
export function setLab(v) { lab = v; if (!v) endFlow(); need = 40; }
// The goo of `from` goes to `to`. The pod there stays empty until the goo comes.
export function sendGoo(from, to, back) {
  endFlow(); if (calm() || document.hidden || !paint) return;
  flow = { from, to, back, q: 0 }; wake();
}
function endFlow() { if (!flow) return; const p = pods.get(flow.to); if (p) p.hold = false; flow = null; }
function drawLab(dt) {
  const at = (id) => { const p = pods.get(id); return p && p.want && !p.lost && p.size.x > .3 ? p.place.at : null; };
  if (flow) {
    const p = pods.get(flow.to); flow.q += dt / (flow.back ? 1.25 : .95);
    if (p) p.hold = flow.q < .86;
    if (p && !p.hold && !flow.hit) { flow.hit = true; stir(flow.to, 1, .5, .55); }
    if (flow.q >= 1) endFlow();
  }
  const { ids, column, open, back, faint } = lab, i0 = flow ? ids.indexOf(flow.from) : -1, i1 = flow ? ids.indexOf(flow.to) : -1;
  for (let i = 0; i < ids.length - 1; i++) {
    const a = at(ids[i]), b = at(ids[i + 1]); if (!a || !b) continue;
    const x0 = a.x + a.w / 2 - 1, n = column ? b.y - b.h - a.y + 2 : b.x - b.w / 2 + 1 - x0; if (n < 3) continue;
    const moves = flow && !flow.back && i >= i0 && i < i1, q = moves ? clamp(flow.q * 1.2) * (i1 - i0) - (i - i0) : 1;
    paint.tube({ m: column ? [0, 1, 1, 0, a.x, a.y - 1] : [1, 0, 0, 1, x0, Math.min(a.y, b.y) - Math.min(TUBE, Math.min(a.w, b.w) * .11) * 2], n, d: 0, r: column ? TUBE * .72 : Math.min(TUBE, Math.min(a.w, b.w) * .11), tops: [0, 0], col: GREEN.map((v) => v * (moves ? 1 : .60)), live: moves ? 1 - clamp(flow.q * 5 - 4) : 0, time: clock, faint,
      goo: moves ? [-20, q >= 1 ? n + 20 : clamp(q) * n] : i < open ? [-20, n + 20] : [0, 0] });
  }
  back.forEach((w, k) => {
    const a = at(w.from), b = at(w.to); if (!a || !b) return;
    // The three ways end side by side at the pod of the work.
    const side = (1 - k) * .14 * 2, moves = flow && flow.back && flow.from === w.from, col = RED.map((v) => v * (moves ? 1 : .5));
    const d = (column ? 11 : 26) + k * (column ? 9 : 20) + (column ? Math.max(a.w, b.w, lab.wide || 0) / 2 : 0), xb = b.x + side * -b.w * .8, yb = b.y - b.h * (.42 + side * .6), ya = a.y - a.h * .45;
    const n = column ? ya - yb : a.x - xb; if (n < 12) return; const long = n + d * 2;
    const goo = moves ? [mix(-150, long + 40, clamp(flow.q * 1.1)), mix(0, long + 190, clamp(flow.q * 1.1))] : [0, 0];
    paint.tube({ m: column ? [0, -1, -1, 0, a.x, ya] : [-1, 0, 0, 1, a.x, Math.max(a.y, b.y) + 1], n, d, r: BACK_TUBE, tops: column ? [a.w / 2 - 1, b.w / 2 - 1] : [0, 0], col: w.used || moves ? col : [.1, .1, .1], live: moves ? 1 : w.used ? .12 : 0, time: clock, faint: faint * (w.used || moves ? .9 : .5), goo });
  });
}
const coming = new Set();
// The UFO will bring this job, so its pod waits for it.
export const isComing = (id) => coming.has(id);
export function expect(id) { coming.add(id); setTimeout(() => arrive(id), 6000); }
function arrive(id, fromY) {
  if (!coming.delete(id)) return;
  bus.dispatchEvent(new CustomEvent("arrive", { detail: id }));
  const p = pods.get(id); if (!p || !p.waits) return;
  p.waits = false; if (fromY != null && !calm()) { p.fall.x = fromY; p.size.x = .3; p.fall.v = 200; p.thud = true; }
  goo.poke(p.slot, .5, .8, .8); wake();
}
export function stir(id, force = .4, x = .2 + Math.random() * .6, y = .5 + Math.random() * .3, sound = true) {
  const p = pods.get(id); if (!p) return;
  goo.poke(p.slot, x, y, force); p.flash = Math.max(p.flash || 0, force); if (sound && force > .3) play(BLUB, { x: p.place.x, loud: force }); wake(true);
}

// ---- the UFO's work

const cards = document.createElement("canvas"); cards.width = 288; cards.height = 192;
function drawCard(kind, title, sub) {
  const g = cards.getContext("2d"); g.clearRect(0, 0, 288, 192); g.fillStyle = "#ece8df"; g.beginPath(); g.roundRect(8, 8, 272, 176, 26); g.fill();
  g.strokeStyle = "#1f8a4c"; g.lineWidth = 9; g.lineCap = "round"; g.lineJoin = "round";
  if (kind === "ok") { g.beginPath(); g.moveTo(44, 62); g.lineTo(58, 76); g.lineTo(84, 48); g.stroke(); }
  else if (kind === "pr") { g.fillStyle = "#7a4fc0"; g.strokeStyle = "#7a4fc0"; g.lineWidth = 7; for (const [x, y] of [[46, 42], [46, 82], [80, 82]]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } g.beginPath(); g.moveTo(46, 42); g.lineTo(46, 82); g.moveTo(80, 82); g.lineTo(80, 58); g.quadraticCurveTo(80, 42, 62, 42); g.stroke(); }
  else { g.beginPath(); g.arc(62, 62, 22, 0, 7); g.stroke(); g.fillStyle = "#1f8a4c"; g.beginPath(); g.arc(62, 62, 6, 0, 7); g.fill(); }
  g.fillStyle = "#0d0d13"; g.font = '600 50px "Plex Sans", sans-serif'; g.fillText(title.slice(0, 8), 102, 80, 166);
  g.fillStyle = "#5d5a54"; g.font = '400 22px "Plex Mono", monospace'; g.fillText(sub.length > 17 ? sub.slice(0, 16) + "…" : sub, 38, 134, 214);
  g.fillStyle = "#cfcabf"; g.fillRect(38, 152, 150, 6);
  if (paint) paint.face(cards);
  face = null;
}
let face = null;
// The UFO keeps a result in its beam: the pull request of the job on the screen. null: it has nothing.
export function keep(kind, title, sub, id) {
  if (!kind) { ufo.prize = null; return; }
  const p = pods.get(id), a = p && !p.lost && p.place.at; if (ufo.prize && ufo.prize.title === title) return;
  ufo.prize = { kind, title, sub, x: a ? a.x : ufo.x, y: a ? a.y - a.h * .4 : ufo.y + ufo.w * .5, w: 96, h: 64, spin: 0, rot: 0, fade: 0, glow: .12, mode: "prize" }; wake();
}
function drawPrize() { const i = ufo.prize; drawCard(i.kind, i.title, i.sub); face = i; }

export function drag(x, y) { if (!ufo.drag) { alien.jolt(.6); ufo.nose = null; } ufo.drag = { x, y }; pointer.x = x; pointer.y = y; pointer.still = 0; pointer.here = true; wake(); }
export function dragEnd() { ufo.drag = null; wake(); }

// The link is in the hands of the UFO. `answer({ok, id, deliver})` says how it ends.
export function take(x, y, title, sub) {
  drawCard("issue", title, sub);
  const state = { done: false, ok: null }, item = { x, y, w: 96, h: 64, spin: 0, rot: 0, fade: 0, glow: 0, mode: "held" };
  alien.see(x, y, 1.6);
  ufo.grab(item, state, function* (ok) {
    const p = () => pods.get(ok.id);
    if (!ok.id || !p() || p().lost || !ledge) { if (ok.id) arrive(ok.id); return; }
    const over = () => { const a = p() ? p().place.at : { x: ufo.x, y: ufo.y + 200, h: 100 }; return { x: a.x, y: a.y - a.h - ufo.w * .42 }; };
    alien.see(over().x, over().y, 1.4);
    yield ufo.fly(over, 20);
    ufo.shine(() => { const a = p() ? p().place.at : over(); return [a.x, a.y]; }, ufo.w * .33);
    yield ufo.wait(.22); const a = p() && p().place.at; if (a) arrive(ok.id, ufo.mouth()[1] - a.y + a.h * .3);
    yield ufo.wait(.62); ufo.dark(); yield ufo.wait(.12);
  });
  wake();
  return (answer) => { state.ok = answer; state.done = true; wake(); };
}

// The UFO comes with a result in its beam and puts it on an element.
export function bring(kind, title, sub, node, done) {
  if (calm() || document.hidden || ufo.trips.length > 1) { done && done(); return; }
  ufo.send(function* () {
    const r = () => { const b = node.isConnected ? node.getBoundingClientRect() : { left: ufo.x, top: ufo.y, width: 0, height: 0 }; return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
    if (!node.isConnected) { done && done(); return; }
    yield ufo.fly(() => ({ x: W + ufo.w, y: Math.min(ufo.home.y, H * .4) }), 90);
    drawCard(kind, title, sub);
    const over = () => { const q = r(); return { x: q.x, y: Math.max(ufo.w * .28, q.y - ufo.w * .72) }; };
    const item = { x: ufo.x, y: ufo.y + ufo.w * .6, w: 96, h: 64, spin: 0, rot: 0, fade: 0, glow: .2, mode: "carried" }; ufo.item = item;
    ufo.shine(() => [item.x, item.y + 44], ufo.w * .24);
    alien.see(over().x, over().y, 2);
    yield ufo.fly(over, 14);
    item.mode = "land"; item.v = 0; item.to = () => { const q = r(); return [q.x, q.y]; };
    yield () => item.mode === "gone";
    ufo.item = null; ufo.dark(); dust.burst(r().x / H, r().y / H, 60, .5); done && done();
    yield ufo.wait(.15);
  });
  wake();
}
// A short visit with the beam on, for a check result.
export function visit(id, good) {
  if (calm() || ufo.busy || ufo.drag || document.hidden) return;
  const p = pods.get(id); if (!p || p.lost) return;
  ufo.send(function* () {
    yield ufo.fly(() => { const a = p.place.at; return { x: a.x, y: Math.max(ufo.w * .3, a.y - a.h - ufo.w * .30) }; }, 20);
    ufo.shine(() => { const a = p.place.at; return [a.x, a.y - a.h * .3]; }, ufo.w * .3); if (!good) ufo.alarm = 1;
    yield ufo.wait(.35); stir(id, .7, .5, .4);
    yield ufo.wait(.4); ufo.dark();
  });
}
export function peek(id) { const p = pods.get(id); if (!p) return; const until = clock + 2.6; ufo.nose = () => { if (clock > until) ufo.nose = null; const a = p.place.at; return [a.x, a.y - a.h]; }; alien.see(p.place.x, p.place.y - p.place.h / 2, 1.3); wake(); }
export const podY = (id) => { const p = pods.get(id); return p ? p.place.at.y - p.place.at.h * .5 : H / 2; };
export function cheer() { alien.cheer(); dust.burst(alien.x / H, (alien.y - alien.h * .5) / H, 220, 1); play(CHIRP, { x: alien.x, variant: 12, loud: .8 }); wake(); }
export function party(x, y, n = 80, f = .6) { dust.burst(x / H, y / H, n, f); }

// ---- the pointer

let lx = 0, ly = 0, lt = 0;
addEventListener("pointermove", (e) => {
  const t = performance.now(), dt = Math.max(8, t - lt) / 1000; pointer.x = e.clientX; pointer.y = e.clientY;
  if (t - lt < 200) { pointer.vx = near(pointer.vx, clamp((e.clientX - lx) / dt, -4000, 4000), dt, .03); pointer.vy = near(pointer.vy, clamp((e.clientY - ly) / dt, -4000, 4000), dt, .03); }
  lx = e.clientX; ly = e.clientY; lt = t; pointer.still = 0; pointer.here = e.pointerType !== "touch"; stir_(); wake();
}, { passive: true });
document.addEventListener("pointerleave", () => { pointer.here = false; pointer.still = 99; });
let touched = performance.now(), quietFor = 0;
const stir_ = () => { touched = performance.now(); };
addEventListener("keydown", () => { stir_(); wake(); }, true); addEventListener("pointerdown", () => { stir_(); wake(); }, true);

const FREE = "a, button, input, textarea, label, summary, dialog, pre, .diff, .panel, .detail, #inbox";
addEventListener("pointerdown", (e) => {
  if (e.button || !(e.target instanceof Element) || e.target.closest(FREE)) return;
  if (ufo.hit(e.clientX, e.clientY)) { ufo.gulp.v += 4; bus.dispatchEvent(new Event("ufo")); e.preventDefault(); }
  else if (alien.hit(e.clientX, e.clientY)) { alien.poke(e.clientX); wakeUp(); e.preventDefault(); }
  else dust.burst(e.clientX / H, e.clientY / H, 26, .35);
});
let overUfo = false, overAlien = false;
function hover() {
  const on = pointer.here && pointer.still < .3, u = on && ufo.hit(pointer.x, pointer.y), a = on && !u && alien.hit(pointer.x, pointer.y);
  if (u !== overUfo) { overUfo = u; document.documentElement.toggleAttribute("data-ufo", u); if (u) play(TICK, { x: pointer.x }); }
  if (a !== overAlien) { overAlien = a; if (a) alien.aL.v += .8, alien.aR.v -= .8; }
}

// The UFO parks above this pod while its pull request waits for the checks. null: it goes home.
let parked = null;
export function park(id, light = .42) {
  ufo.light = light; if (id === parked) return; parked = id;
  wake(true);
}

// ---- mood and sleep

let mood = "idle", sleepMs = 240000, restless = performance.now();
try { sleepMs = Number(sessionStorage.getItem("abduct-sleep-ms")) || sleepMs; } catch {}
export function setMood(m) { wakeUpIf(m !== "idle"); if (m === mood) return; mood = m; restless = performance.now(); need = 40; wake(); }
function wakeUp() { restless = performance.now(); if (alien.mood === "sleep") alien.jolt(1); }
function wakeUpIf(yes) { if (yes) restless = performance.now(); }
function moods() {
  const now = performance.now();
  if (mood !== "idle" || (pointer.still < .2 && now - restless < sleepMs) || ufo.drag || ufo.busy) restless = now;
  const sleepy = mood === "idle" && now - restless > sleepMs;
  if (sleepy && ufo.asleep === false) { ufo.asleep = true; } else if (!sleepy && ufo.asleep) { ufo.asleep = false; }
  if (!sleepy || ufo.asleep) alien.feel(sleepy ? "sleep" : mood);
  // A pointer that comes near wakes him.
  if (alien.mood === "sleep" && pointer.still < .2 && Math.hypot(pointer.x - alien.x, pointer.y - (alien.y - alien.h * .6)) < alien.h * .5) wakeUp();
}

// ---- quality: watch the time between frames, and use fewer pixels and less dust when the computer cannot follow

const LEVELS = [[2, 1300], [1.5, 1000], [1.15, 700], [.85, 400], [.6, 200]];
let level = 0, patience = 900, fixed = false, slow = 0, good = 0, n = 0, unit = 1, frames = 0, work = 0, gap = 16.7;
const ratio = () => Math.min(devicePixelRatio || 1, LEVELS[level][0]);
try { const q = sessionStorage.getItem("abduct-quality"); if (q != null) { level = +q; fixed = true; } } catch {}
function judge(ms) {
  gap += (Math.min(ms, 100) - gap) * .05;
  if (fixed || ms > 120 || frames < 150) return;      // a start or one long stop is not a slow computer
  if (ms > 24) { slow += ms > 40 ? 3 : 1; good = 0; } else { slow = Math.max(0, slow - .5); good++; }
  if (slow > 45 && level < LEVELS.length - 1) { level++; slow = 0; patience *= 2; sow(); }
  else if (good > patience && level > 0) { level--; good = 0; slow = 0; sow(); }
}
function sow() { const want = LEVELS[level][1]; n = Math.round(want * clamp(W * H / 1.15e6, .5, 1.5)); unit = H; dust.init(Math.min(4000, n), W / H, 11); for (let i = 0; i < 30; i++) dust.step(33, -9, -9, 0, 0, 0, 0, 0); }
export const stats = () => ({ level, gap: +gap.toFixed(2), work: +work.toFixed(2), frames, dust: dust.count, dpr: ratio(), painter: paint && paint.kind });

// ---- the loop

// Each frame costs about the same, whatever it shows, so the number of frames is the cost. The scene says how fast it moves,
// and gets as many frames as it needs. Between frames the loop rests on a timer, so the browser rests too. Input ends the rest at once.
const QUIET = 20000;
let nap = 0, napEnds = 0, smooth = false, slowly = false;
export function wake(soft) {
  if (nap) { if (soft && napEnds - performance.now() < 45) return; clearTimeout(nap); nap = 0; }
  if (!raf && paint && !document.hidden) raf = requestAnimationFrame(loop);
}
function next(step) { if (step) { napEnds = performance.now() + step; nap = setTimeout(() => { nap = 0; raf = requestAnimationFrame(loop); }, step - 9); } else raf = requestAnimationFrame(loop); }
// Work on the page that can wait for the next frame of the scene. One frame for both costs half of two frames.
const later = [];
export function withFrame(f) { if (!paint || calm()) return requestAnimationFrame(f); later.push(f); wake(true); }
let need = 0;
const moving = (s, v) => Math.abs(s.v) > v;
// The time to the next frame in ms. 0 is the next one.
function pace(now) {
  if (now - touched < 600 || ufo.drag || ufo.busy || ufo.item || shown < .97 || alien.hop >= 0 || alien.giggle > 0) return 0;
  if (ufo.speed > (parked != null ? .03 : .07)) return 0;
  for (const k in spots) { const p = spots[k]; if (moving(p.ox, 12) || moving(p.oy, 12) || moving(p.oh, 12)) return 0; }
  for (const p of pods.values()) if (moving(p.size, .05) || moving(p.fall, 8) || moving(p.place.ox, 12) || moving(p.place.oy, 12) || moving(p.place.oh, 12)) return 0;
  const near_ = now - touched < 3000;
  if (alien.lively) return near_ ? 33 : 50;
  if (alien.mood === "sleep") return 900;
  if (!slowly) return near_ ? 33 : mood === "work" || mood === "ask" ? 50 : 66;
  let busy = mood === "work" || mood === "ask"; for (const p of pods.values()) if (p.flash > .06) busy = true;
  return busy ? 66 : parked != null ? 130 : 500;
}
function loop(now) {
  if (document.hidden) { raf = 0; last = 0; return; }        // `raf` stays set while the frame runs, so nothing starts a second loop
  const c = calm(), ms = last ? now - last : 16; last = now;
  if (smooth && ms < 250 && seen && !c) judge(ms);
  for (const f of later.splice(0)) f();
  const t0 = performance.now();
  // The user is not here, or looks at another window: everything drifts more slowly, with fewer frames.
  slowly = now - touched > QUIET || now - touched > 3000 && !document.hasFocus();
  frame(clamp(ms / 1000, .001, 1), c);
  work += (performance.now() - t0 - work) * .05; frames++;
  // With less motion, the scene is a picture: it is drawn when something changes, and while a change settles.
  raf = 0;
  if (c) { need = need > 0 ? need - 1 : 0; smooth = false; if (need > 0 || ufo.busy || ufo.drag) next(0); else last = 0; }
  else { const step = pace(now); smooth = !step; next(step); }
}
// The wasm module takes 100 ms at most in one step.
function steps(dt, f) { for (let ms = dt * 1000; ms > .5; ms -= 100) f(Math.min(ms, 100)); }

const cols = { green: [.050, .088, .064], violet: [.064, .050, .082] };
let tempo = 1, lift = 0, askGlow = 0, beamGlow = 0, shown = 0;
function frame(dt, c) {
  if (innerWidth !== W || innerHeight !== H) { W = innerWidth; H = innerHeight; sow(); stale = true; jumpNext = true; }
  // With nobody here, all that only drifts does so at a third of its speed. Then a few frames each second are enough.
  tempo = near(tempo, slowly ? .34 : 1, dt, .8);
  clock += dt; pointer.still += dt; pointer.vx *= Math.exp(-dt / .12); pointer.vy *= Math.exp(-dt / .12);
  if (stale || scrollY !== spots.alien.scroll) measure();
  for (const k in spots) c ? 0 : spots[k].step(dt);
  hover(); moods();
  shown = c ? 1 : near(shown, 1, dt, .35);

  const A = spots.alien.at; alien.x = A.x; alien.y = A.y; alien.h = A.h; alien.fade = shown;
  ufo.home = homeOf(); ufo.fade = shown;
  const bed = nodes.bed ? spots.bed.at : { x: ufo.home.x, y: ufo.home.y };
  const under = parked != null && pods.get(parked); ufo.park = under && under.want && !under.lost && !under.waits ? () => under.place.at : null;
  const u = ufo.step(dt, { pointer: pointer.here ? pointer : null, bed, wants: overUfo && pointer.still > .25, slow: slowly, tempo }, c);
  // The words step back when the UFO flies over them.
  const r = ufo.w * .5, cross = !!over && ufo.x + r > over.left && ufo.x - r < over.right && ufo.y + r * .6 > over.top && ufo.y - r * .6 < over.bottom;
  if (cross !== crossed) { crossed = cross; document.body.toggleAttribute("data-over", cross); }
  const near_ = Math.hypot(ufo.x - A.x, ufo.y - (A.y - A.h * .6));
  if (ufo.speed > .3 && near_ < A.h * 2 && alien.mood !== "sleep" && alien.lookUntil < alien.t) alien.see(ufo.x, ufo.y, .25);
  const pose = alien.step(dt, { slow: slowly, ufo: [ufo.x, ufo.y], pointer: pointer.here ? pointer : null, spot: [ufo.x, ufo.y + ufo.w * .2, A.h * .5, u.power * (.10 + .55 * (ufo.scan ? 0 : ufo.beam)) * clamp(1.6 - near_ / (A.h * 1.1))] }, c);

  // ---- dust
  if (!c) steps(dt * (ufo.busy ? 1 : tempo), (ms) => dust.step(ms, pointer.here ? pointer.x / H : -9, pointer.here ? pointer.y / H : -9, pointer.vx / H, pointer.vy / H, u.mouth[0] / H, u.mouth[1] / H, ufo.scan ? 0 : ufo.beam));

  // ---- paint
  paint.begin(W, H, ratio());
  ledgeOn = c ? +!!ledge : near(ledgeOn, ledge ? 1 : 0, dt, .25);
  askGlow = near(askGlow, alien.mood === "ask" ? 1 : 0, dt, .3); beamGlow = near(beamGlow, ufo.beam, dt, .08);
  const px = pointer.here ? (pointer.x / W - .5) : 0, py = pointer.here ? (pointer.y / H - .5) : 0; lift = c ? 0 : near(lift, px, dt, .4); drift = c ? 0 : near(drift, py, dt, .4);
  const g = 1 + askGlow * (1.1 + .3 * Math.sin(clock * 4.4)) + alien.tips * .15, cy = A.y - A.h * .52, blue = .05 * (1 - ufo.asleep * .8) + .16 * beamGlow;
  paint.room({
    l1: [A.x - lift * 30, cy, Math.max(A.h * 1.05, W * .20), A.h * .95], c1: cols.green.map((v) => v * g), l2: [W * .06 - lift * 60, -H * .02 - drift * 40, W * .48, H * .72], c2: cols.violet,
    l3: [ufo.x, ufo.y + ufo.w * (.35 + beamGlow * .5), ufo.w * 1.25, ufo.w * (1 + beamGlow)], c3: [.36 * blue, .78 * blue, 1 * blue], l4: [pointer.x, pointer.y, 260, 260], c4: pointer.here && !c ? [.012, .015, .017] : [0, 0, 0], ledge: ledgeY, ledgeOn, time: c ? 0 : clock,
  });
  near_dust = near(near_dust, ledge ? .95 : .42 + .5 * ufo.beam, dt, .3);
  paint.dust(dust.data(), dust.count, unit, [-lift * 46, -drift * 34], near_dust, ledgeOn > .5 ? ledgeY : 1e5);

  const s = A.h / 905, up = 1 - clamp(alien.up / (A.h * .35));
  paint.glow(A.x + 6 * s, A.y - 8 * s, 370 * s, 46 * s, [0, 0, 0, .75 * up * shown], 1.2);
  if (alien.tips > .02) for (const t of [alien.tipL, alien.tipR]) paint.glow(t[0], t[1], 125 * s * (1 + alien.tips * .25), 125 * s * (1 + alien.tips * .25), [.34 * alien.tips, .62 * alien.tips, .26 * alien.tips, 0], 2.2);
  if (ufo.legs.x > .5) paint.glow(ufo.x, ufo.y + ufo.w * .33, ufo.w * .5, ufo.w * .07, [0, 0, 0, .6 * ufo.legs.x], 1.2);
  paint.alien(pose);

  if (lab) drawLab(dt);
  for (const p of [...pods.values()]) drawPod(p, dt, c);
  if (u.beam) {
    if (!ufo.scan && nodes.ledge && Math.abs(u.beam.ty - ledgeY) < 30) paint.glow(u.beam.tx, u.beam.ty, u.beam.foot * 1.25, u.beam.foot * .22, [.20 * ufo.beam, .5 * ufo.beam, .7 * ufo.beam, 0], 1.6);
    paint.beam(u.beam);
  }
  const thing = ufo.item || ufo.prize; if (thing && ufo.prize && !ufo.item && face !== ufo.prize) drawPrize();
  if (thing && thing.fade > .01) paint.item(thing);
  paint.ufo(u);
  paint.end(); if (!seen) { seen = true; document.documentElement.setAttribute("data-stage", paint.kind); }
  engine(ufo.scan ? ufo.beam * .4 : ufo.beam, ufo.speed, ufo.x, !slowly && !c && shown > .5, ufo.asleep, !!ufo.scan);
}
let drift = 0, near_dust = .9;

function drawPod(p, dt, c) {
  const w = p.want, gone = !w || p.lost, st = w ? w.state : p.state; if (w) p.state = st;
  p.size.to(gone || p.waits ? 0 : 1); if (c) p.size.set(p.size.t); else { p.size.step(dt); p.fall.step(dt); p.place.step(dt); }
  if (p.thud && p.fall.x > -4) { p.thud = false; p.fall.v *= .25; stir(p.id, .9, .5, .9); }
  if (!w && p.size.x < .02) { pods.delete(p.id); free.push(p.slot); return; }
  if (p.size.x < .02) return;
  const a = p.place.at, z = Math.max(.01, p.size.x), W_ = a.w * z, H_ = a.h * z;
  if (a.y < -80 || a.y - a.h > H + 80) return;
  const mx = (pointer.x - (a.x - W_ / 2)) / W_, my = (pointer.y - (a.y - H_)) / H_, far = Math.hypot(Math.max(0, Math.abs(mx - .5) - .5), Math.max(0, Math.abs(my - .5) - .5)), on = pointer.here && pointer.still < 4 && !c ? clamp(1 - far / .55) : 0;
  p.on = near(p.on, on, dt, .15); p.lx = near(p.lx, clamp(mx, .02, .98), dt, .08); p.ly = near(p.ly, clamp(my, .05, .95), dt, .08);
  if (w) { p.level = p.hold ? Math.min(.05, w.level) : w.level; p.heat = near(p.heat, w.heat, dt, .6); }
  const fade = (v, to, s) => (c ? to : near(v, to, dt, s));
  const red = flow && flow.back && flow.from === p.id;      // the goo that goes back is red
  p.alarm = fade(p.alarm, st === "failed" || red ? 1 : st === "again" ? 1 : 0, red ? .06 : .5); p.need = fade(p.need, st === "waiting" ? 1 : 0, .4); p.dim = fade(p.dim, st === "stopped" ? .82 : st === "past" ? .78 : st === "queued" || st === "again" ? .7 : st === "failed" ? .85 : 1, .4); p.flash = (p.flash || 0) * Math.exp(-dt / .35); p.t += dt * (1 + p.heat);
  if (c && !p.set) { p.set = p.level; for (let i = 0; i < 90; i++) goo.step(p.slot, 33, .5, .5, 0, p.level, 0); } else if (c && p.set !== p.level) { p.set = p.level; for (let i = 0; i < 60; i++) goo.step(p.slot, 33, .5, .5, 0, p.level, 0); }
  p.full = fade(p.full, p.level, .35); const empty = p.level < .02 && p.full < .02;
  if (!c && !empty) steps(st === "working" || st === "waiting" ? dt : dt * tempo, (ms) => goo.step(p.slot, ms, p.lx, p.ly, p.on * .95, p.level, p.heat));
  if (empty) p.balls.fill(0); else { p.balls.set(goo.balls(p.slot)); const z_ = clamp(p.full / .07); if (z_ < 1) for (let i = 2; i < p.balls.length; i += 4) p.balls[i] *= z_; }
  const life = creature(p, w, st, dt, c, empty);
  const sq = clamp(p.fall.v * .00018, -.12, .12), beat = st === "waiting" && !c ? .5 + .5 * Math.sin(clock * 4.4) : 0;
  const x = a.x, y = a.y + Math.min(0, p.fall.x), light = empty ? 0 : (.10 + .10 * p.heat + .22 * p.flash + .16 * beat) * z * p.dim, col = p.alarm > .5 ? [.9, .3, .28] : p.need > .5 ? [.75, .6, 1] : p.mood.ice > .5 ? [.5, .62, .75] : p.mood.blue > .5 ? [.40, .75, 1] : [.45, .9, .6];
  paint.glow(x, y - H_ * .06, W_ * .85, H_ * .16, col.map((v) => v * light).concat(0), 1.4);
  paint.glow(x, y - 1, W_ * .52, H_ * .04, [0, 0, 0, .7], 1.1);
  paint.pod({ x, y, w: a.w, h: a.h, sx: z * (1 - sq), sy: z * (1 + sq), balls: p.balls, time: c ? 3 : p.t, dim: p.dim, alarm: p.alarm, need: p.need, glass: st === "later" ? .6 : 1, hot: clamp(p.heat * .5 + p.flash + beat * .7), lamp: [p.lx, p.ly], lampOn: p.on, ...life });
}

// The height of the skin of the goo at x. A bubble that rises has no goo below it, so it does not count.
function skin(b, x) {
  const inside = (y) => { let f = 0; for (let i = 0; i < b.length; i += 4) { const r = b[i + 2], w = r * r / ((x - b[i]) ** 2 + (y - b[i + 1]) ** 2 + 1e-5); f += w * w; } return f > 1; };
  for (let y = .02; y < .9; y += .025) if (inside(y) && inside(y + .07) && inside(y + .14)) return y;
  return .86;
}
// The goo is a creature. This finds its head in the goo, and moves its eyes. storyOf says what its state means.
function creature(p, w, st, dt, c, empty) {
  const story = w && w.face === false ? null : storyOf(st), soft = (v, to, s) => (c ? to : near(v, to, dt, s)), b = p.balls;
  for (const k of TRAITS) p.mood[k] = soft(p.mood[k], story ? story[k] : 0, k === "ice" ? .9 : .3);
  p.seen = soft(p.seen, story && !empty ? 1 : 0, .3); p.grown = soft(p.grown, story && w ? w.grown || 0 : 0, .8);
  const m = p.mood;
  if (m.hatch > .01) for (let i = 0; i < b.length; i += 4) { // the part that stands out of the glass becomes a round head
    const up = clamp((.62 - b[i + 1]) / .5) * m.hatch; b[i] = .5 + (b[i] - .5) * (1 - .34 * up); b[i + 1] -= .035 * up;
  }
  // The head is the middle of the goo. The antennae stand on the skin.
  if (!empty) {
    const fx = p.fx, top = skin(b, fx), deep = Math.max(.12, .9 - top), s = clamp(deep * .30, .10, .165), at_ = Math.max(.1, top); let n = 0, x = 0;
    for (let i = 0; i < b.length; i += 4) { const k = b[i + 2] * clamp(1.2 - Math.abs(b[i + 1] - at_ - .15) / .3); n += k; x += b[i] * k; }
    p.fx = soft(p.fx, n ? clamp(x / n, .34, .66) : .5, .3); p.top = soft(p.top, top, .3); p.fs = soft(p.fs, s, .3); p.fy = soft(p.fy, top + Math.max(deep * .40, s * 1.15), .3);
    p.roots = [-1, 1].map((side, i) => soft(p.roots[i], Math.min(skin(b, p.fx + side * p.fs * .5), p.top + .08), .3));
  }
  // It looks at the pointer when that is near, up when the UFO is there, and at the user when it asks.
  const t = p.t * .5, look = m.wide > .5 ? [0, .1] : p.on > .15 ? [clamp((p.lx - p.fx) * 3, -1, 1), clamp((p.ly - p.fy) * 3, -1, 1)] : m.blue > .5 ? [0, -1] : [Math.sin(t) + Math.sin(t * 2.3) * .4, .45].map((v) => clamp(v, -1, 1));
  p.gx = soft(p.gx, look[0], .14); p.gy = soft(p.gy, look[1], .14);
  p.blink -= dt; if (p.blink < -.16) p.blink = 2.5 + Math.random() * 4;
  const lid = p.blink < 0 && !slowly && !c ? Math.abs(p.blink + .08) / .08 : 1;
  return { face: [p.fx, p.fy, p.fs * (1 + .14 * m.wide), p.seen], eyes: [m.open, m.happy, m.cross, m.shut], gaze: [p.gx, p.gy], lid: Math.max(.06, lid), wide: m.wide, blue: m.blue, hatch: m.hatch, broken: m.broken, ice: m.ice, roots: p.roots, grown: p.grown * p.seen, sway: c ? 0 : Math.sin(p.t * 1.3) * (1 - m.ice) };
}

export async function start() {
  await wasmReady;
  const [cast, maps] = await Promise.all([picture("assets/cast.webp"), picture("assets/maps.png")]);
  try { paint = await makePainter(el, { cast, maps }); } catch (e) { console.warn("abduct: no WebGL.", e && e.message); }
  if (!paint) { let c = el; if (paint === null && !el.getContext("2d")) { c = el.cloneNode(); el.replaceWith(c); } paint = makeFlat(c, { cast }); }
  sow(); stale = true; wake();
}
export function redraw() { need = 40; wake(); }
document.addEventListener("visibilitychange", () => { last = 0; if (!document.hidden) { restless = Math.max(restless, performance.now() - sleepMs * .9); wake(); } });
addEventListener("resize", () => { stale = true; need = 5; wake(); }); addEventListener("scroll", () => { need = Math.max(need, 3); wake(); }, { passive: true });
calmMotion.addEventListener("change", redraw);
