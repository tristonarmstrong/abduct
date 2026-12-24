// The choice for a pull request: review it, or work on it. The UFO holds the link above two empty pods. The user drags the link into a pod,
// clicks a pod, or presses R or W. Escape lets the link fall. The stage paints the link and the pods; the buttons here are real.
import { $, h, put } from "./dom.js";
import { play, PRESS, TICK } from "./sfx.js";
import * as stage from "./stage.js";

const box = $("choice");
const WAYS = [["review", "Review it", "Read only. You decide what goes to GitHub."], ["work", "Work on it", "Changes the code and pushes to this pull request."]];
let now = null;
export const choosing = () => !!now;
export const picked = () => !!(now && now.mode);

// `pick(mode)` hears the choice, `drop()` hears that the user does not want it.
export function openChoice({ number, repo, held, pick, drop }) {
  const back = document.activeElement, c = (now = { held, pick, drop, back, mode: "", near: "", born: performance.now(), over: "" });
  c.ways = WAYS.map(([mode, name, text]) => {
    const w = { mode, id: "choice/" + mode, glass: h("span.glass") };
    w.node = h("button.way", { type: "button", "data-mode": mode, "aria-describedby": "way-" + mode, "aria-keyshortcuts": mode[0].toUpperCase(), onclick: () => choose(w), onpointerenter: () => over(mode), onpointerleave: () => over(""), onfocus: () => c.redraw(), onblur: () => c.redraw() },
      w.glass, h("b", null, name, " ", h("kbd", { "aria-hidden": "true" }, mode[0].toUpperCase())), h("small", { id: "way-" + mode }, text));
    return w;
  });
  c.redraw = () => { if (now === c && c.show) c.show(); };
  c.spots = { alien: h("i.spot.h-alien"), ufo: h("i.spot.h-ufo"), bed: h("i.spot.h-bed"), ledge: h("i.h-ledge"), words: null };
  c.grip = h("div.grip", { "aria-hidden": "true", onpointerdown: lift }); c.from = h("p.from"); c.rest = h("i.spot.h-link");
  c.quit = h("button.quiet", { type: "button", onclick: () => dismiss() }, "Never mind"); c.ask = h("h2", { id: "choice-ask" }, "What shall I do with it?");
  box.replaceChildren(h("div.asks", null, c.from, c.ask, c.quit), h("div.ways", { role: "group", "aria-labelledby": "choice-ask" }, c.ways.map((w) => w.node)), c.rest, c.grip, ...Object.values(c.spots).filter(Boolean));
  box.hidden = false; box.removeAttribute("data-picked"); document.body.toggleAttribute("data-choice", true);
  for (const id of ["home", "job"]) $(id).inert = true;
  name(number, repo);
  held.hold(() => { const r = (c.mode ? c.ways.find((w) => w.mode === c.mode).glass : c.rest).getBoundingClientRect(); return c.hand || { x: r.left + r.width / 2, y: c.mode ? r.top - 44 : r.top + r.height / 2 }; });
  c.ways[0].node.focus({ preventScroll: true });
}
function name(number, repo) {
  put(now.from, `Pull request #${number}, ${repo}`);
  put($("say-card"), `This is pull request #${number} of ${repo}. Review it, or work on it?`);
}
// A new link takes the place of the one that the UFO holds.
export function swapLink({ number, repo, x, y }) { now.held.swap(x, y, "#" + number, repo); now.hand = null; now.born = performance.now(); name(number, repo); }

export const places = () => now && now.spots;
// The two pods. The one that the user looks at gets some goo, so each color has its meaning before the choice.
export function choicePods() {
  return now.ways.map((w) => {
    const on = now.mode ? now.mode === w.mode : now.over ? now.over === w.mode : w.node.matches(":focus-visible");
    w.node.toggleAttribute("data-on", on);
    return { id: w.id, node: w.glass, cool: w.mode === "review", state: "choice", level: on ? now.full ? .4 : .2 : 0, heat: on ? .5 : 0 };
  });
}
export const onChange = (f) => { if (now) now.show = f; };
function over(mode) { if (!now || now.mode || now.over === mode) return; now.over = mode; if (mode) { play(TICK, { x: innerWidth / 2 }); stage.stir("choice/" + mode, .3, .5, .7, false); } now.redraw(); }

function choose(w) {
  const c = now; if (!c || c.mode || performance.now() - c.born < 150) return;
  c.mode = w.mode; c.hand = null; c.held.grip(false); box.dataset.picked = w.mode; play(PRESS); c.redraw();
  for (const x of c.ways) x.node.setAttribute("aria-disabled", "true");
  put(c.ask, w.mode === "review" ? "I review it." : "I work on it."); c.quit.hidden = true;
  c.pick(w.mode);
}
// The link is taken: it goes into the pod, and the pod is full of life. Then `done` runs, and the choice closes.
export function fillPod(done) {
  const c = now, w = c.ways.find((x) => x.mode === c.mode);
  c.held({ into: () => { const r = w.glass.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .6]; }, in: () => { c.full = true; c.redraw(); stage.stir(w.id, 1, .5, .8); setTimeout(() => { if (now === c) { closeChoice(); done(w.id); } }, 420); } });
}
export function dismiss() {
  const c = now; if (!c || c.mode) return;
  c.held(null); closeChoice(); c.drop();
}
export function closeChoice() {
  const c = now; if (!c) return; now = null;
  const inside = box.contains(document.activeElement);
  box.hidden = true; box.replaceChildren(); document.body.removeAttribute("data-choice"); put($("say-card"), "");
  for (const id of ["home", "job"]) $(id).inert = false;
  if (!inside) return;
  const to = c.back && c.back !== document.body && c.back.isConnected && c.back.offsetParent && c.back.id !== "link" ? c.back : $("home").hidden ? null : $("open-type");
  if (to) queueMicrotask(() => to.focus({ preventScroll: true }));      // after the page is back
}

// ---- the link in the hand of the user

const inPod = (x, y) => now.ways.find((w) => { const r = w.node.getBoundingClientRect(), g = 26; return x > r.left - g && x < r.right + g && y > r.top - g * 1.5 && y < r.bottom + g; });
function lift(e) {
  const c = now; if (!c || c.mode || e.button) return;
  e.preventDefault(); c.grip.setPointerCapture(e.pointerId); box.toggleAttribute("data-lift", true); play(PRESS, { loud: .7 });
  const [ix, iy] = c.held.at(), dx = ix - e.clientX, dy = iy - e.clientY;
  const move = (m) => { c.hand = { x: m.clientX + dx, y: m.clientY + dy }; c.held.grip(true); const w = inPod(m.clientX, m.clientY); over(w ? w.mode : ""); };
  const end = (m) => {
    c.grip.removeEventListener("pointermove", move); c.grip.removeEventListener("pointerup", end); c.grip.removeEventListener("pointercancel", end); box.removeAttribute("data-lift");
    if (now !== c || c.mode) return;
    c.held.grip(false); const w = m.type === "pointerup" && c.hand && inPod(m.clientX, m.clientY); c.hand = null;
    if (w) choose(w); else over("");
  };
  c.grip.addEventListener("pointermove", move); c.grip.addEventListener("pointerup", end); c.grip.addEventListener("pointercancel", end);
}

// Keys while the user chooses. true: the key is used.
export function choiceKey(e) {
  if (!now || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return !!now && e.key === "Enter" && !!e.repeat;
  if (e.key === "Escape") { dismiss(); return true; }
  const step = { ArrowLeft: 0, ArrowRight: 1 }[e.key]; if (step != null) { now.ways[step].node.focus(); return true; }
  const w = now.ways.find((x) => x.mode[0] === e.key.toLowerCase()); if (w) { choose(w); return true; }
  return false;
}
