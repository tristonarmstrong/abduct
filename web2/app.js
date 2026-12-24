// Abduct. Keeps the state, draws home, and tells the stage, the job view and the inbox what happened.
import { $, h, put, workLink, outLink, ago, post } from "./dom.js";
import * as stage from "./stage.js";
import { play, bindMute, TICK, PRESS, PASS, CALL, DONE, FAIL, HATCH, BREAK, FREEZE, POP, CHIRP } from "./sfx.js";
import { isOver, levelOf, grownOf, hasComment, doneOf } from "./stages.js";
import { JobView, prNo } from "./job.js";
import { bindInbox, setCards, waiting, cardKey } from "./inbox.js";
import "./feel.js";

const jobs = new Map();
let inbox = [], ready = null, seq = 0, loaded = false, online = true, showAll = false, recent = null;

const link = $("link"), form = $("drop"), voice = $("voice"), home = $("home");
const view = new JobView($("job"), stage.withFrame);
bindMute($("mute"));
bindInbox((id) => jobs.get(id), (id) => { inbox = inbox.filter((c) => c.id !== id); soon(); }, () => { mood(); if (view.id) pots(); stage.moved(); });
// The steps of the job are here: the lab jumps to its present state.
view.onReady = () => { pots(); mood(); stage.moved(); };
// The pod of a job: on its own page, it is the pod of the current stage.
const podOf = (id) => (view.id === id ? view.pod : id);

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
    if (s.seq < seq) view.close(); // a new start of the app: read the job again
    view.pause();
    seq = s.seq; ready = s.ready; inbox = s.inbox || [];
    jobs.clear();
    for (const j of s.jobs) jobs.set(j.id, j);
    online = loaded = true; retry = 0; loading = null;
    for (const e of held.splice(0)) if (e.seq > seq) take(e, true); else view.take(e);
    setCards(inbox);
    if (view.id && jobs.has(view.id)) { view.open(jobs.get(view.id)); soon(); } else route();
  } catch {
    loading = null; online = false; soon();
    setTimeout(load, Math.min(8000, 700 * 2 ** retry++));
  }
}

let tapAt = 0;
function take(e, quiet) {
  if (e.seq) { if (e.seq <= seq) return; seq = e.seq; }
  view.take(e);
  const seen = !view.id || view.id === e.job;       // the alien acts only for the job on the screen
  switch (e.type) {
    case "ready": ready = e.value; soon(); break;
    case "job": {
      const j = e.value, old = jobs.get(j.id);
      if (!old && asking && !quiet) stage.expect(j.id);
      jobs.set(j.id, j);
      if (view.id === j.id) { const way = view.update(j); if (way && !quiet && !document.body.hasAttribute("data-card")) stage.sendGoo(way.from, way.to, way.back); }
      if (!quiet && old && old.status !== j.status) j.status === "watching" ? opened(j, seen) : ended(j, seen);
      // A person merged the pull request some time after the job was done.
      else if (!quiet && old && j.pr_state === "merged" && old.pr_state !== "merged") opened(j, seen);
      soon(); break;
    }
    case "stage":
      if (quiet) break;
      // The end of the watch is the big moment, and that comes with the job itself.
      if (e.stage === "watch") { if (e.status === "fail") { stage.stir(podOf(e.job), .4, .5, .5, false); if (seen) { stage.alien.jolt(.5); play(CHIRP, { x: stage.alien.x, variant: 5, loud: .8 }); } } break; }
      if (e.status === "pass") { stage.stir(podOf(e.job), .8, .5, .5, false); if (seen && e.stage !== "ship") play(PASS, { x: podX(e.job) }); }
      else if (e.status === "fail" && seen) {
        // If this fault ended the job, the glass breaks, and that sound comes in its place.
        setTimeout(() => { const j = jobs.get(e.job); if (j && !isOver(j)) play(FAIL, { loud: .5, x: podX(e.job) }); }, 160);
        if (view.id) stage.alien.jolt(.8);
      }
      break;
    case "tool": if (!quiet && seen) { stage.alien.press(1); stage.stir(podOf(e.job), .34, undefined, undefined, false); if (view.id) play(POP, { x: stage.alien.x }); } break;
    case "edit": if (!quiet && seen) stage.stir(podOf(e.job), .5); break;
    case "delta": case "tool_out": {
      const now = performance.now(); if (quiet || !seen || now - tapAt < 130) break;
      tapAt = now; stage.alien.press(.32); if (Math.random() < .2) stage.stir(podOf(e.job), .1); break;
    }
    case "check": if (quiet || e.status === "run") break;
      if (e.where === "ci") stage.stir(podOf(e.job), .35, .5, .4, false); else if (seen) stage.visit(podOf(e.job), e.status !== "fail"); break;
    case "card":
      if (!inbox.some((c) => c.id === e.value.id)) inbox = [...inbox, e.value];
      setCards(inbox); if (!quiet) { play(CALL, { x: stage.alien.x }); stage.stir(podOf(e.job), .6, .5, .6, false); tell(e.value); }
      soon(); break;
    case "answered": inbox = inbox.filter((c) => c.id !== e.card); setCards(inbox); soon(); break;
  }
}
const podX = (id) => { const n = view.id === id ? view.vat : rows.get(id)?.glass; if (!n) return null; const r = n.getBoundingClientRect(); return r.left + r.width / 2; };

// The pull request is open and its checks run: a small moment. The big one comes when the job is done.
function opened(j, seen) {
  play(PASS, { x: podX(j.id) }); stage.stir(podOf(j.id), .8, .5, .5, false);
  if (seen) { stage.alien.nod(); const n = podX(j.id); if (n != null) stage.party(n, stage.podY(podOf(j.id)), 40, .4); }
}

// The job can end while the checks did not end well: a person closed the pull request, or CI still fails. Then there is no party.
// The same after a comment that needed no work.
const SO_SO = /closed|\bfail|waits|still runs|cancel|changed the branch|comment/i;
function ended(j, seen) {
  // First the sound of the pod, then the alien says what he thinks of it.
  const then = (ms, f) => setTimeout(f, ms), at = { x: podX(j.id) };
  if (j.status === "done" && SO_SO.test(j.now || "")) { play(HATCH, { ...at, loud: .6 }); then(500, () => play(PASS, at)); if (seen) stage.alien.nod(); }
  else if (j.status === "done") {
    recent = { mood: "done", until: Date.now() + 9000 }; play(HATCH, at); then(480, () => { play(DONE, at); if (seen) stage.cheer(); }); stage.stir(podOf(j.id), 1, .5, .5, false);
    // On the page of the job, the UFO keeps the result in its beam (see `mood`). At home, it brings it.
    const pr = view.id === j.id ? null : (j.pr_url || "").match(/\/pull\/(\d+)/), to = () => { const r = rows.get(j.id); return r && (r.pr.hidden ? r.now : r.pr); };
    // The link is there at once. The UFO only makes a show of it.
    setTimeout(() => { const n = to(); if (n && pr && n.isConnected) stage.bring(prKind(j), "#" + pr[1], j.repo, n, () => { n.classList.add("landed"); setTimeout(() => n.classList.remove("landed"), 1400); }); }, 700);
  } else if (j.status === "failed") { recent = { mood: "failed", until: Date.now() + 9000 }; play(BREAK, at); then(780, () => play(FAIL, { ...at, loud: .7 })); }
  else if (j.status === "stopped") play(FREEZE, at);
  if (recent) setTimeout(mood, 9100);
}

// The card of a pull request shows its real state.
const prKind = (j) => ({ merged: "merged", closed: "closed" })[j.pr_state] || "pr";
function mood() {
  const j = view.id && jobs.get(view.id), all = [...jobs.values()];
  stage.setMood(waiting() ? "ask" : j ? ({ done: "done", failed: "failed", working: "work", watching: "watch" }[j.status] || "idle")
    : recent && recent.until > Date.now() ? recent.mood : all.some((x) => x.status === "working") ? "work" : all.some((x) => x.status === "watching") ? "watch" : "idle");
  // The UFO parks above the current stage of the job on the screen. At home, above a pull request that waits for its checks.
  // Not while there is a question.
  const on = j ? /^(working|watching|waiting)$/.test(j.status) && j : all.filter((x) => x.status === "watching" && rows.has(x.id)).sort((a, b) => a.created_at - b.created_at)[0];
  const card = document.body.hasAttribute("data-card"), prize = j && j.status === "done" && j.pr_url && !card && view.part === "";
  stage.park(on && !card ? podOf(on.id) : null, j && j.status === "working" ? .30 : j ? .62 : .42);
  prize ? stage.keep(prKind(j), "#" + prNo(j), j.repo, podOf(j.id)) : stage.keep(null);
}

function tell(card) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  try { const note = new Notification("Abduct needs you", { body: card.title, tag: card.id }); note.onclick = () => { focus(); note.close(); }; } catch {}
}

// ---- home

let due = 0;
function soon() { if (!due) due = setTimeout(() => { due = 0; paint(); }, 30); }

const rows = new Map(), pods = $("pods");
const rank = { waiting: 0, working: 1, watching: 2, queued: 3 };
function paint() {
  const all = [...jobs.values()], open = all.filter((j) => !isOver(j)), line = open.filter((j) => j.status === "queued").sort((a, b) => a.created_at - b.created_at), cards = waiting();
  put($("calm"), !loaded || cards ? "" : "Nothing needs you.");
  const busy = open.length > 0, only = busy && open.every((j) => j.status === "watching");
  put($("head-1"), only ? "I watch the checks." : busy ? "I am on it." : "Drop a link."); put($("head-2"), busy ? "You can look away." : "Get a pull request.");
  const bad = !online ? "I lost the connection to Abduct. I try again." : ready && !ready.gh ? "gh is not signed in. Run gh auth login." : ready && !ready.podman ? "Podman is not here. I cannot work without it." : ready && !ready.box ? "The work box is not built yet." : "";
  put($("trouble"), bad); $("trouble").hidden = !bad;
  document.body.toggleAttribute("data-offline", !online);
  // Few jobs need a small floor. Then the scene is lower and larger.
  document.body.dataset.floor = !all.length ? "none" : all.length > fits() ? "deep" : "some";
  sign(cards);

  // Waiting first, then work, then the line, then the newest results.
  const sorted = all.sort((a, b) => (rank[a.status] ?? 4) - (rank[b.status] ?? 4) || (isOver(a) ? (b.ended_at || 0) - (a.ended_at || 0) : a.created_at - b.created_at));
  const room = fits(), shown = sorted.slice(0, room), rest = sorted.slice(room), keep = new Set();
  shown.forEach((j, i) => {
    let r = rows.get(j.id);
    if (!r) rows.set(j.id, (r = pod(j)));
    fill(r, j, line.indexOf(j)); keep.add(j.id);
    if (pods.children[i] !== r.node) pods.insertBefore(r.node, pods.children[i] || null);
  });
  for (const [id, r] of rows) if (!keep.has(id)) { r.node.remove(); rows.delete(id); }
  older(rest);

  pots(shown); mood();
}
let left = null;           // the pod that comes back from the lab
function pots(shown = []) {
  if (view.id && view.lab) { stage.setLab(view.tubes()); stage.setPods(view.pods()); left = view.pod; }
  else if (!home.hidden) { stage.setLab(null); stage.setPods(shown.map((j) => ({ id: j.id, as: left && left.startsWith(j.id + "/") ? left : null, node: rows.get(j.id).glass, ...look(j) }))); }
}
const look = (j) => ({ state: j.status, level: levelOf(j), grown: grownOf(j), heat: j.status === "working" ? .55 : j.status === "waiting" ? .3 : j.status === "watching" ? .16 : 0 });

function fits() {
  const W = document.documentElement.clientWidth, w = home.hidden ? 0 : pods.clientWidth;
  if (W < 820) return 6;
  return Math.max(3, Math.min(9, Math.floor(((w || W * .55) + 16) / 166)));
}

function pod(j) {
  const r = {};
  r.node = h("div.pod", null, h("a.in", { href: "#" + j.id, onpointerenter: (e) => play(TICK, { x: e.clientX }), onclick: (e) => { from = r.glass; } },
    r.glass = h("span.glass"), r.title = h("b"), r.now = h("span.now"), r.repo = h("small")), r.pr = h("span.pr", { hidden: true }));
  return r;
}
function fill(r, j, place) {
  r.node.dataset.status = j.status; r.node.dataset.pr = j.pr_state || ""; r.node.toggleAttribute("data-coming", stage.isComing(j.id));
  put(r.title, j.title); put(r.repo, `${j.repo} #${j.number}`);
  const ci = j.status === "watching" && (j.now || "").match(/(\d+) of (\d+)/);
  put(r.now, ci ? `CI: ${ci[1]} of ${ci[2]} ready` : hasComment(j) ? "New comment" : j.status === "queued" && j.pr_url ? "CI failed, I fix it next" : j.status === "queued" ? (place > 0 ? `Next after ${place}` : "Next") : { waiting: "Needs you", done: doneOf(j), failed: "Did not work", stopped: "Stopped", watching: "I watch its checks" }[j.status] || j.now);
  r.node.title = j.title;
  if (r.url !== j.pr_url) { r.url = j.pr_url; r.pr.replaceChildren(...(j.pr_url ? [outLink(j.pr_url, `PR #${prNo(j)}`)] : [])); r.pr.hidden = !j.pr_url; }
}

function older(list) {
  const box = $("older");
  if (!list.length) { box.replaceChildren(); box.key = ""; return; }
  const key = showAll + list.map((j) => j.id + j.status + j.pr_state).join();
  if (box.key === key) return; box.key = key;
  box.replaceChildren(h("button.quiet", { type: "button", "aria-expanded": String(showAll), onclick: () => { showAll = !showAll; play(PRESS); paint(); } }, showAll ? "Hide" : `${list.length} more`),
    ...(showAll ? [h("ul", null, list.slice(0, 300).map((j) => h("li", null, h("a", { href: "#" + j.id }, h("b", null, j.title), h("small", null, `${j.repo} #${j.number}`), h("span", null, { done: doneOf(j), failed: "Did not work", stopped: "Stopped", queued: "Waits" }[j.status] || j.now), h("time", null, isOver(j) ? ago(j.ended_at || j.created_at) : ""))))) ] : []));
}

// ---- the link

const HINT = "Drop a GitHub issue or pull request on this window, or paste it.";
let voiceTimer = 0;
function speak(text = HINT, kind = "", ms = 0) {
  clearTimeout(voiceTimer);
  put(voice, text); form.dataset.kind = kind;
  const t = $("toast"), away = home.hidden && text !== HINT;
  put(t, away ? text : ""); t.dataset.kind = kind; t.toggleAttribute("data-on", away);
  if (ms) voiceTimer = setTimeout(() => speak(), ms);
}
speak();

let asking = false;
async function send(text, x, y) {
  const url = workLink(text || ""), u = stage.ufo;
  if (asking) return false;
  if (x == null) { x = u.x; y = u.y + u.w * 1.05; }
  const m = url && url.match(/com\/(.+)\/(issues|pull)\/(\d+)/);
  const answer = stage.take(x, y, m ? "#" + m[3] : "?", m ? m[1] : "not an issue");
  if (!url) { setTimeout(() => answer(null), 420); speak(/\S/.test(text || "") ? "That is not a GitHub issue or pull request." : "There is no link in that.", "bad", 6500); return false; }
  asking = true; speak("I read the link.");
  try {
    const { job } = await post("api/drop", { url });
    if (job && !jobs.has(job.id)) { stage.expect(job.id); jobs.set(job.id, job); }
    answer({ id: job && job.id });
    speak(job ? `Got it. #${job.number} is mine now.` : "Got it.", "good", 4200);
    link.value = ""; typing(false); soon();
    return true;
  } catch (e) { answer(null); speak(e.message, "bad", 8000); return false; }
  finally { asking = false; }
}

// The field shows after the first key, or after a click on the UFO.
function typing(on) {
  form.toggleAttribute("data-typing", on);
  if (on) { if (document.activeElement !== link) link.focus({ preventScroll: true }); } else if (document.activeElement === link) link.blur();
}
link.addEventListener("focus", () => typing(true));
link.addEventListener("blur", () => setTimeout(() => { if (!link.value && document.activeElement !== link) typing(false); }, 120));
link.addEventListener("input", () => { if (form.dataset.kind === "bad") speak(); play(TICK, { loud: .7, x: stage.ufo.x }); });
form.addEventListener("submit", (e) => { e.preventDefault(); if (link.value.trim()) send(link.value); });
$("open-type").addEventListener("click", () => { play(PRESS); typing(true); });
stage.bus.addEventListener("ufo", () => { play(PRESS); if (!home.hidden && !document.body.hasAttribute("data-card")) requestAnimationFrame(() => typing(true)); });

stage.bus.addEventListener("arrive", (e) => { const r = rows.get(e.detail); if (r) r.node.removeAttribute("data-coming"); });

let dragEnd = 0;
function dragging(on) {
  if (document.body.hasAttribute("data-drag") === on) return;
  document.body.toggleAttribute("data-drag", on);
  if (on) speak("Let go. I take it."); else stage.dragEnd();
}
addEventListener("dragover", (e) => {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragging(true); stage.drag(e.clientX, e.clientY);
  // Browsers do not always say that a drag left the window. No news means it left.
  clearTimeout(dragEnd); dragEnd = setTimeout(() => { dragging(false); speak(); }, 500);
});
addEventListener("drop", (e) => {
  e.preventDefault(); clearTimeout(dragEnd); dragging(false);
  const d = e.dataTransfer, list = (d.getData("text/uri-list") || "").split(/\r?\n/).find((l) => l && l[0] !== "#");
  send(list || d.getData("text/plain"), e.clientX, e.clientY);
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
    if (el === link) { link.value = ""; typing(false); speak(); }
    else if (!field && view.id) location.hash = view.part ? encodeURIComponent(view.id) : "";
    return;
  }
  if (field || e.ctrlKey || e.metaKey || e.altKey || home.hidden) return;
  if (e.key.length === 1 && /[\w:/.]/.test(e.key)) typing(true);
});

// ---- views

let from = null, first = true;
function route() {
  if (!loaded) return;
  // #job, #job/stage or #job/log
  let id = "", part = "";
  try { [id, part = ""] = location.hash.slice(1).split("/").map(decodeURIComponent); } catch {}
  const job = jobs.get(id), same = job ? view.id === id : !home.hidden && !home.hasAttribute("data-leave");
  if (!same || first) {
    if (job) {
      // Zoom into the pod: home grows around it and goes away. The stage moves the pod itself.
      if (!first && !matchMedia("(prefers-reduced-motion: reduce)").matches && !home.hidden) {
        const r = (from && from.isConnected ? from : home).getBoundingClientRect();
        home.style.transformOrigin = `${r.left + r.width / 2}px ${r.top + r.height / 2 + scrollY}px`;
        home.setAttribute("data-leave", ""); setTimeout(() => { if (home.hasAttribute("data-leave")) { home.removeAttribute("data-leave"); home.hidden = !!view.id; } }, 300);
      } else home.hidden = true;
      $("job").hidden = false;
      if (view.id !== id) view.open(job);
      view.show(part);
      document.body.dataset.view = "job";
      stage.setPlaces({ alien: view.spots.alien, ufo: view.spots.ufo, bed: view.spots.bed, ledge: part ? null : view.spots.ledge, words: null }, first);
    } else {
      home.removeAttribute("data-leave"); home.hidden = false; $("job").hidden = true; view.close(); document.body.dataset.view = "home"; scrollTo(0, 0);
      stage.setPlaces({ alien: $("spot-alien"), ufo: $("spot-ufo"), bed: $("spot-bed"), ledge: $("ledge"), words: $("head-2").parentNode }, first);
    }
    if (form.dataset.kind) speak();
    from = null; first = false;
  } else if (job && view.part !== part) {
    view.show(part);
    stage.setPlaces({ ledge: view.part ? null : view.spots.ledge });
  }
  paint(); stage.moved();
}
addEventListener("hashchange", () => { play(PRESS, { loud: .7 }); route(); });
// While a view moves in, its parts are not at their places yet. Look again when it stands.
for (const t of ["animationend", "transitionend"]) document.addEventListener(t, (e) => { if (e.target === $("job") || e.target === home || e.propertyName === "top") stage.moved(); });
let wide = 0; addEventListener("resize", () => { clearTimeout(wide); wide = setTimeout(paint, 120); });

let signed = null;
function sign(cards) {
  const one = view.id && jobs.get(view.id);
  const title = cards ? `(${cards}) Needs you - Abduct` : one ? `#${one.number} ${one.title} - Abduct` : "Abduct";
  if (document.title !== title) document.title = title;
  if (signed === !!cards) return;
  signed = !!cards;
  const k = '<path fill="K" d="M11 8h3.2v6.6L19.6 8h3.9l-6 7.2L24 24h-4l-4.6-6.5-1.2 1.4V24H11z"/>';
  $("favicon").href = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' + (cards
    ? `<rect width="32" height="32" rx="9" fill="#86e3a6"/>${k.replace("K", "#0c1a13")}` : `<rect width="32" height="32" rx="9" fill="#0c1a13"/>${k.replace("K", "#ece8df")}`) + "</svg>");
}

sign(0); connect();
document.fonts.load('600 40px "Plex Sans"').catch(() => {});
stage.start();
// On a small window the alien looks over the top of the card, so the page must know its height.
new ResizeObserver(() => { document.documentElement.style.setProperty("--card", $("inbox").offsetHeight + "px"); stage.moved(); }).observe($("inbox"));
