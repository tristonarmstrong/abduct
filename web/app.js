// Factory. Keeps the state, draws home, and sends events to the job view and the inbox.
import { $, h, put, calm, workLink, outLink, span, ago, post, plural, STAGES, isOver } from "./dom.js";
import { play, bindMute, TICK, DROP, PRESS, STAMP, CALL, DONE, FAIL } from "./sfx.js";
import { makeDrop } from "./fluid.js";
import { JobView } from "./job.js";
import { bindInbox, setCards, waiting, cardKey } from "./inbox.js";

const jobs = new Map();
let inbox = [], ready = null, seq = 0, loaded = false, online = true, showAll = false;

const well = $("well"), pool = $("pool"), link = $("link"), dropForm = $("drop"), voice = $("voice");
const drop = makeDrop($("blood"));
const view = new JobView($("job"), (el) => drop.house(el));
bindMute($("mute"));
bindInbox((id) => jobs.get(id), (id) => { inbox = inbox.filter((c) => c.id !== id); soon(); });

// ---- the stream of events

let source = null, retry = 0, loading = null, held = [];
function connect() {
  source = new EventSource("api/events");
  source.onopen = load;
  source.addEventListener("e", (m) => { let e; try { e = JSON.parse(m.data); } catch { return; } loading || !loaded ? held.push(e) : take(e); });
  source.onerror = () => {
    online = false; soon();
    if (source.readyState === EventSource.CLOSED) { source.close(); setTimeout(connect, Math.min(8000, 500 * 2 ** retry++)); }
  };
}

// Load the state after the stream opens. Events that come in between wait in `held`.
async function load() {
  if (loading) return;
  loading = true;
  try {
    const res = await fetch("api/state");
    if (!res.ok) throw 0;
    const s = await res.json();
    if (s.seq < seq) view.close(); // a new factory: read the job again
    view.pause();
    seq = s.seq; ready = s.ready; inbox = s.inbox || [];
    jobs.clear();
    for (const j of s.jobs) jobs.set(j.id, j);
    online = loaded = true; retry = 0; loading = null;
    for (const e of held.splice(0)) if (e.seq > seq) take(e, true); else view.take(e);
    setCards(inbox);
    if (view.id && jobs.has(view.id)) view.open(jobs.get(view.id)); else route();
    soon();
  } catch {
    loading = null; online = false; soon();
    setTimeout(load, Math.min(8000, 700 * 2 ** retry++));
  }
}

function take(e, quiet) {
  if (e.seq) { if (e.seq <= seq) return; seq = e.seq; }
  view.take(e);
  switch (e.type) {
    case "job": {
      const j = e.value, old = jobs.get(j.id);
      jobs.set(j.id, j);
      if (view.id === j.id) view.update(j);
      if (!quiet && old && old.status !== j.status) { if (j.status === "done") { play(DONE); drop.splash(0.5, 0.6, 0.8); } else if (j.status === "failed") play(FAIL); }
      soon();
      break;
    }
    case "stage": if (!quiet) { if (e.status === "pass") play(STAMP); else if (e.status === "fail") play(FAIL, 0.5); } break;
    case "card":
      if (!inbox.some((c) => c.id === e.value.id)) inbox = [...inbox, e.value];
      setCards(inbox); if (!quiet) { play(CALL); tell(e.value); }
      soon(); break;
    case "ready": ready = e.value; soon(); break;
    case "answered": inbox = inbox.filter((c) => c.id !== e.card); setCards(inbox); soon(); break;
  }
}

function tell(card) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try { const note = new Notification("factory needs you", { body: card.title, tag: card.id }); note.onclick = () => { focus(); note.close(); }; } catch {}
}

// ---- home

let due = 0;
function soon() { if (!due) due = setTimeout(() => { due = 0; paint(); }, 30); }

const rows = new Map();
function paint() {
  const all = [...jobs.values()], busy = all.filter((j) => j.status === "working"), line = all.filter((j) => j.status === "queued").sort((a, b) => a.created_at - b.created_at);
  const cards = waiting(), open = all.filter((j) => !isOver(j));
  put($("calm"), !loaded || cards ? "" : open.length ? "nothing needs you. the factory works." : "nothing needs you. the factory rests.");
  sign(cards);

  const t = $("trouble"), bad = !online ? "no connection to the factory. it will try again." : ready && !ready.gh ? "gh is not signed in. run gh auth login." : ready && !ready.podman ? "podman is not here. the factory cannot work without it." : ready && !ready.box ? "the work box is not built yet." : "";
  put(t, bad); t.hidden = !bad;
  document.body.toggleAttribute("data-offline", !online);

  const w = view.id && jobs.get(view.id);
  drop.level(w ? (w.status === "done" ? 1 : (STAGES.indexOf(w.stage) + (w.status === "queued" ? 0 : 0.6)) / 6) : open.length ? Math.min(0.95, 0.42 + 0.13 * open.length) : 0.24);
  $("job").toggleAttribute("data-beats", !!w && w.status === "working");

  // Waiting first, then work, then the queue, then the newest result.
  const rank = { waiting: 0, working: 1, queued: 2 };
  const sorted = all.sort((a, b) => (rank[a.status] ?? 3) - (rank[b.status] ?? 3) || (isOver(a) ? (b.ended_at || 0) - (a.ended_at || 0) : a.created_at - b.created_at));
  const cap = open.length + 8, list = showAll ? sorted.slice(0, 300) : sorted.slice(0, cap);
  $("work").hidden = !all.length;
  put($("line-note"), open.length > 1 ? "one job at a time. the others wait." : open.length ? "one job at a time." : "all work is done.");
  const box = $("jobs"), keep = new Set();
  list.forEach((j, i) => {
    let r = rows.get(j.id);
    if (!r) rows.set(j.id, (r = row(j)));
    fill(r, j, line.indexOf(j)); keep.add(j.id);
    if (box.children[i] !== r.node) box.insertBefore(r.node, box.children[i] || null);
  });
  for (const [id, r] of rows) if (!keep.has(id)) { r.node.remove(); rows.delete(id); }
  let more = box.querySelector(".older");
  if (sorted.length > list.length && !showAll) { if (!more) box.append(more = h("button.older", { type: "button", onclick: () => { showAll = true; play(PRESS); paint(); } })); put(more, `${sorted.length - list.length} older`); box.append(more); }
  else if (more) more.remove();

  const b = busy[0] || open.find((j) => j.status === "waiting"), tag = $("busy");
  tag.hidden = !b;
  if (b) { tag.href = "#" + b.id; put(tag, `#${b.number} ${calm(b.now)}`); }
  wires();
}

function row(j) {
  const r = {};
  r.node = h("div.job", null,
    h("a.what", { href: "#" + j.id, onpointerenter: () => play(TICK, 0.7) }, r.title = h("span"), r.repo = h("small")),
    r.bar = h("div.bar", { "aria-hidden": "true" }, r.fill = h("i")),
    r.now = h("p.state"), r.time = h("p.time"));
  return r;
}
function fill(r, j, place) {
  r.node.dataset.status = j.status;
  put(r.title, j.title); put(r.repo, `${j.repo} #${j.number}`);
  const at = STAGES.indexOf(j.stage);
  r.fill.style.width = (j.status === "done" ? 100 : j.status === "queued" ? 0 : ((at + 0.5) / 6) * 100) + "%";
  const key = j.status + j.now + place + j.pr_url;
  if (r.key !== key) {
    r.key = key;
    if (j.status === "done") r.now.replaceChildren(j.pr_url ? outLink(j.pr_url, "pull request") : "done");
    else if (j.status === "waiting") r.now.replaceChildren(h("b.stamp", null, "needs you"));
    else put(r.now, j.status === "queued" ? (place > 0 ? `waits, ${place} before it` : "next") : j.status === "failed" ? "failed" : j.status === "stopped" ? "stopped" : calm(j.now));
  }
  put(r.time, isOver(j) ? ago(j.ended_at || j.created_at) : j.started_at ? span(Date.now() - j.started_at) : "");
}
setInterval(() => { if (!$("home").hidden && !document.hidden) for (const [id, r] of rows) { const j = jobs.get(id); if (j) put(r.time, isOver(j) ? ago(j.ended_at || j.created_at) : j.started_at ? span(Date.now() - j.started_at) : ""); } }, 1000);

// Red lines from the drop to its labels, as on the moon at blood-lang.org.
function wires() {
  if ($("home").hidden) return;
  const W = well.getBoundingClientRect(), P = pool.getBoundingClientRect();
  $("wires").setAttribute("viewBox", `0 0 ${W.width} ${W.height}`);
  const px = (f) => P.left - W.left + P.width * f, py = (f) => P.top - W.top + P.height * f, unit = P.height / P.width;
  const go = (path, dot, label, fx, fy) => {
    const on = label && !label.hidden && innerWidth > 760;
    path = $(path); dot = $(dot);
    path.style.display = dot.style.display = on ? "" : "none";
    if (!on) return;
    const r = label.getBoundingClientRect(), x = px(0.5 + fx * unit), y = py(fy), ly = r.top - W.top + 13;
    const right = r.left - W.left > x, lx = right ? r.left - W.left - 10 : r.right - W.left + 10;
    const bend = right ? lx - 34 : lx + 34;
    path.setAttribute("d", `M${x} ${y}L${bend} ${ly}H${lx}`);
    dot.setAttribute("cx", x); dot.setAttribute("cy", y);
  };
  go("wire-voice", "dot-voice", voice, 0.1, 0.4);
  go("wire-busy", "dot-busy", $("busy"), -0.13, 0.72);
}
new ResizeObserver(wires).observe(well);
document.fonts.ready.then(wires);

// ---- the drop target

const IDLE = "drop a link here";
let voiceTimer = 0;
function speak(text, kind = "", ms = 0) {
  clearTimeout(voiceTimer);
  put(voice, text); dropForm.dataset.kind = kind;
  const t = $("toast"), away = $("home").hidden && text !== IDLE;
  put(t, away ? text : ""); t.dataset.kind = kind; t.toggleAttribute("data-on", away);
  if (ms) voiceTimer = setTimeout(() => speak(IDLE), ms);
  wires();
}

let asking = false;
async function send(text) {
  const url = workLink(text || "");
  if (!url) { speak(/\S/.test(text || "") ? "this is not a github issue or pull request." : "there is no link in that.", "bad", 6000); play(FAIL, 0.5); return false; }
  if (asking) return false;
  asking = true; speak("reads the link");
  try {
    const { job } = await post("api/drop", { url });
    if (job && !jobs.has(job.id)) jobs.set(job.id, job);
    play(DROP); drop.splash(0.5, 0.55, 1);
    speak(job ? `#${job.number} is in` : "it is in", "good", 3200);
    link.value = ""; typing(false); soon();
    return true;
  } catch (e) { speak(calm(e.message), "bad", 8000); play(FAIL, 0.5); return false; }
  finally { asking = false; }
}

// The input shows after the first key press, or after a click on the drop.
function typing(on) {
  if (on && dropForm.dataset.kind !== "bad") speak("then press enter"); else if (!on && voice.textContent === "then press enter") speak(IDLE);
  dropForm.toggleAttribute("data-typing", on);
  if (!on && document.activeElement === link) link.blur();
  wires();
}
link.addEventListener("focus", () => typing(true));
link.addEventListener("blur", () => { if (!link.value) typing(false); });
link.addEventListener("input", () => { if (dropForm.dataset.kind === "bad") speak("then press enter"); play(TICK, 0.6); });
dropForm.addEventListener("submit", (e) => { e.preventDefault(); if (link.value.trim()) send(link.value); });
pool.addEventListener("click", () => { link.focus({ preventScroll: true }); drop.splash(0.5, 0.6, 0.35); play(PRESS); });

const spot = (e) => { const r = $("blood").getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch" || $("home").hidden) return;
  const [x, y] = spot(e), near = x > -0.05 && x < 1.05 && y > -0.05 && y < 1.05;
  near ? drop.pull(x, y, 0.22) : drop.rest();
}, { passive: true });

let dragEnd = 0;
const dragging = (on) => { if (document.body.hasAttribute("data-drag") !== on) { document.body.toggleAttribute("data-drag", on); on ? (speak("let go", "drag"), play(TICK)) : drop.rest(); } };
addEventListener("dragover", (e) => {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragging(true); const [x, y] = spot(e); drop.pull(x, y, 1);
  // Browsers do not always say that a drag left the window. No news means it left.
  clearTimeout(dragEnd); dragEnd = setTimeout(() => { dragging(false); speak(IDLE); }, 400);
});
addEventListener("drop", (e) => {
  e.preventDefault(); clearTimeout(dragEnd); dragging(false);
  const d = e.dataTransfer, list = (d.getData("text/uri-list") || "").split(/\r?\n/).find((l) => l && l[0] !== "#");
  send(list || d.getData("text/plain"));
});
addEventListener("paste", (e) => {
  if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target !== link) return;
  const text = e.clipboardData.getData("text/plain");
  if (e.target === link && !workLink(text)) return;
  e.preventDefault(); send(text);
});

addEventListener("keydown", (e) => {
  if (document.querySelector("dialog[open]")) return;
  if (cardKey(e)) { e.preventDefault(); return; }
  const el = document.activeElement, field = /^(INPUT|TEXTAREA)$/.test(el.tagName);
  if (e.key === "Escape") {
    if (el === link) { link.value = ""; typing(false); speak(IDLE); }
    else if (!field && view.id) location.hash = "";
    return;
  }
  if (field || e.ctrlKey || e.metaKey || e.altKey || $("home").hidden) return;
  if (e.key.length === 1 && /[\w:/.]/.test(e.key)) link.focus({ preventScroll: true });
});

// ---- views and signs

function route() {
  if (!loaded) return;
  let id = "";
  try { id = decodeURIComponent(location.hash.slice(1)); } catch {}
  const job = jobs.get(id), same = job ? view.id === id : !$("home").hidden;
  $("home").hidden = !!job; $("job").hidden = !job;
  if (job) { if (view.id !== id) view.open(job); }
  else if (!same) { view.close(); drop.house(pool); scrollTo(0, 0); }
  if (!same) speak(IDLE);
  paint();
}
addEventListener("hashchange", () => { play(PRESS, 0.7); route(); });

let signed = null;
function sign(cards) {
  const one = view.id && jobs.get(view.id);
  const title = cards ? `(${cards}) needs you - Factory` : one ? `#${one.number} ${one.title} - Factory` : "Factory";
  if (document.title !== title) document.title = title;
  if (signed === !!cards) return;
  signed = !!cards;
  const path = "M494.75 307.36A20 20 0 0 1 529.25 307.36L648.24 510A158 158 0 1 1 375.76 510Z";
  const svg = cards
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="262 272 500 500"><rect x="262" y="272" width="500" height="500" fill="#e8324c"/><path d="${path}" fill="#fff"/><path d="M490 470h44l-8 120h-28zM492 615h40v40h-40z" fill="#0a0a0a"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="287 297 450 450"><path d="${path}" fill="#dc1f3a"/></svg>`;
  $("favicon").href = "data:image/svg+xml," + encodeURIComponent(svg);
}

sign(0); connect();
// Sticky parts stay below the card.
new ResizeObserver(() => document.documentElement.style.setProperty("--inbox", ($("inbox").hidden ? 0 : $("inbox").offsetHeight) + "px")).observe($("inbox"));
