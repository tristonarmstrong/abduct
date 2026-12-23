// The inbox. One question at a time, as the words of the alien, on top of every view.
import { $, h, put, post, diffRows } from "./dom.js";
import { play, PRESS } from "./sfx.js";

const box = $("inbox");
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
let cards = [], shown = null, small = false, sending = false, bornAt = 0, view = null, jobOf = () => null, onGone = () => {}, onMove = () => {};

export function bindInbox(findJob, gone, move) { jobOf = findJob; onGone = gone; onMove = move; }
export const waiting = () => cards.length;

export function setCards(list) {
  cards = list;
  const next = cards.find((c) => c.id === (shown && shown.id)) || cards[0] || null;
  if ((next && next.id) !== (shown && shown.id)) { shown = next; small = false; sending = false; build(); }
  else if (view) count();
}

function count() {
  put(view.count, cards.length > 1 ? `Question 1 of ${cards.length}` : "");
}

function build() {
  document.body.toggleAttribute("data-card", !!shown); document.body.removeAttribute("data-card-small");
  box.hidden = !shown;
  if (!shown) { box.replaceChildren(); view = null; onMove(); return; }
  bornAt = performance.now();
  const c = shown, job = c.job && jobOf(c.job), options = c.options || [];
  // The recommended answer comes first and gets key 1.
  const secret = !!(c.input && c.input.secret), free = c.input || c.kind === "question";
  const star = options.find((o) => o.recommended) || null, rest = options.filter((o) => o !== star);
  // A key is the answer itself, so its card has no recommended button.
  const best = secret ? null : star, order = best ? [best, ...rest] : rest;

  const field = free && h("input", {
    type: c.input && c.input.secret ? "password" : "text", id: "answer", autocomplete: "off", spellcheck: false,
    placeholder: (c.input && c.input.placeholder) || "Or write an answer",
    oninput: () => paint(),
  });
  if (field) field.setAttribute("aria-label", (c.input && c.input.label) || "your answer");
  const buttons = order.map((o, i) => h("button.option", { "data-n": i + 1, type: "button", onclick: () => choose(o) },
    h("kbd", null, String(i + 1)), h("span", null, cap(o.label)), o === best && h("small", null, "Enter")));
  if (best) buttons[0].classList.add("best");
  const send = h("button.option.best.send", { type: "submit" }, h("span", null, secret ? "Save" : "Send"), h("small", null, "Enter"));
  const problem = h("p.problem", { role: "alert" });
  const evidence = c.evidence ? (/^(@@|--- |diff --git)/m.test(c.evidence) ? diffRows(c.evidence).box : h("pre", null, c.evidence)) : null;
  const num = h("span.count");

  const form = h("form.answer", { onsubmit: (e) => { e.preventDefault(); if (field && field.value.trim()) write(); else if (best) choose(best); else if (field) field.focus(); } },
    buttons.length > 0 && h("div.options", { role: "group", "aria-label": "answers" }, buttons),
    field && h("div.write", null, field, send));

  box.replaceChildren(h("div.speech", null,
    h("div.meta", null, job && h("a", { href: "#" + job.id }, `${job.repo} #${job.number}`), num, h("button.later", { type: "button", onclick: () => fold(!small) }, "Later")),
    h("h2", null, c.title),
    c.body && h("p.body", null, c.body),
    evidence && h("div.evidence", { tabIndex: 0, role: "region", "aria-label": "Evidence" }, evidence),
    form, problem));
  view = { count: num, field, send, buttons, order, best, problem, secret, later: box.querySelector(".later") };
  count(); paint(); fold(false); box.classList.remove("open"); void box.offsetWidth; box.classList.add("open");
  if (secret && document.activeElement === document.body) field.focus({ preventScroll: true });
  put($("say-card"), `Needs you. ${c.title}`);
}

function paint() {
  const has = !!(view.field && view.field.value.trim());
  if (view.field) view.field.parentNode.toggleAttribute("data-has", has || view.secret);
  view.send.disabled = !has || sending;
  for (const b of view.buttons) b.disabled = sending;
}

// "Later" makes the card one line. It stays bright and stays on top.
function fold(v) {
  small = v;
  box.toggleAttribute("data-small", small);
  put(view.later, small ? "Open" : "Later"); document.body.toggleAttribute("data-card", !!shown && !small); document.body.toggleAttribute("data-card-small", !!shown && small);
  view.later.setAttribute("aria-expanded", String(!small)); onMove();
}

const write = () => answer("text", view.field.value.trim());
const choose = (o) => answer(o.id, shown.input && !view.secret ? view.field.value.trim() : "");

async function answer(choice, text) {
  if (sending) return;
  sending = true; paint(); play(PRESS); put(view.problem, "");
  const id = shown.id;
  try {
    await post("api/answer", { card: id, choice, text });
    if (view && view.field) view.field.value = "";
    sending = false;
    setCards(cards.filter((c) => c.id !== id));
    onGone(id);
    // The answer was a gesture, so this is a fair time to ask.
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  } catch (e) {
    sending = false;
    if (view && shown && shown.id === id) { put(view.problem, e.message); paint(); }
  }
}

// Keys: 1-4 choose, Enter takes the recommended answer, Escape folds the card.
export function cardKey(e) {
  if (!shown || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  const el = document.activeElement, typing = el && /^(INPUT|TEXTAREA)$/.test(el.tagName);
  if (e.key === "Escape") { if (small || (typing && !box.contains(el))) return false; fold(true); if (box.contains(el)) el.blur(); return true; }
  if (typing || small) return false;
  // A card that just came up must not catch a key meant for something else.
  if (performance.now() - bornAt < 700) return e.key === "Enter" && el === document.body;
  if (/^[1-4]$/.test(e.key) && view.order[+e.key - 1]) { choose(view.order[+e.key - 1]); return true; }
  if (e.key === "Enter" && el === document.body) { if (view.best) choose(view.best); else if (view.field) view.field.focus(); return true; }
  return false;
}
