// The technical part of a job as rows. A row is one line. A click opens it: command and output, change, words of the model.
import { h, put, span, plural, plain, diffRows } from "./dom.js";
import { titleOf } from "./log.js";
import { shotsView } from "./shots.js";
import { insideOf } from "./review.js";
import { VERDICTS, placeOf } from "./stages.js";
import { play, PRESS } from "./sfx.js";

const NS = "http://www.w3.org/2000/svg";
export function icon(name) {
  const s = document.createElementNS(NS, "svg"), u = document.createElementNS(NS, "use");
  s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u);
  return s;
}
const TOOL_ICON = { bash: "run", read: "read", edit: "edit", ask: "ask", done: "check" };
const FEW = 7;               // a thought with fewer words says nothing
const LINES = 400;           // lines of a change in one row
let no = 0;

export function make(it) {
  const r = (it.r = {});
  const toggle = () => { it.open = !it.open; paint(it); play(PRESS, { loud: .7 }); };
  // A row: one button, and below it the part that opens.
  const row = (cls, glyph, title, code) => {
    const id = "step-" + ++no;
    r.body = h("div.inside", { id, hidden: true });
    return h("div.row" + cls, null, h("button.head", { type: "button", onclick: toggle, "aria-expanded": "false", "aria-controls": id }, icon(glyph), r.title = h("span.title", null, title), code ? h("code", null, code) : h("span"), r.end = h("span.end")), r.body);
  };
  let node;
  switch (it.k) {
    case "think": node = row(".s-think", "think", "Thinks"); break;
    case "say": node = row(".s-say", "say", ""); break;
    case "note": { const [first, ...rest] = String(it.text).trim().split("\n"); node = h("div.s-note", null, h("p", null, first), rest.length > 0 && h("ul", null, rest.map((t) => h("li", null, t.replace(/^\s*- /, ""))))); break; }
    case "tool": node = row(".s-tool", TOOL_ICON[it.name] || "run", titleOf(it)); break;
    case "edit": node = row(".s-edit", "edit", titleOf(it), it.path); r.end.append(h("i.plus", null, `+${it.added}`), h("i.minus", null, `−${it.removed}`)); break;
    case "check": node = row(it.ci ? ".s-check.ci" : ".s-check", it.ci ? "orbit" : "run", it.name, it.ci ? "on GitHub" : ""); break;
    case "shots": node = shotsView(it); break;
    case "finding": node = row(".s-finding", "find", "", " "); r.code = node.querySelector("code"); break;
    case "verdict": node = h("div.s-note.s-verdict", null, h("p", null, h("b", null, `${VERDICTS[it.verdict] || "The review is ready"}. `), it.text), it.not_tested && h("p", null, `Not tested: ${it.not_tested}`)); break;
    case "card": node = h("div.s-card", null, icon("ask"), h("p", null, it.card.title), r.end = h("p.reply")); break;
  }
  it.node = node; it.remake = false;
  paint(it);
  return node;
}

const block = (r, key, name, text, cls = "") => {
  if (!r[key]) r.body.append(r[key] = h("section", null, h("h4", null, name), h("pre.out" + cls, { tabIndex: 0, role: "region", "aria-label": name })));
  put(r[key].lastChild, text);
};

export function paint(it) {
  const r = it.r, node = it.node;
  node.toggleAttribute("data-live", !!it.live);
  if (r.body) { r.body.hidden = !it.open; node.toggleAttribute("data-open", !!it.open); node.firstChild.setAttribute("aria-expanded", String(!!it.open)); }
  switch (it.k) {
    case "think": {
      const words = !it.live && it.words ? it.words : (it.words = it.text.length > 4000 ? Math.round(it.text.length / 5.5) : (it.text.match(/\S+/g) || []).length);
      put(r.title, it.live ? "Thinks" : `Thought, ${plural(words, "word")}`);
      node.hidden = words < FEW && !it.live;
      if (it.open) put(r.text || (r.body.append(r.text = h("p.words")), r.text), it.text);
      break;
    }
    case "say":
      put(r.title, it.text.trim().split("\n")[0]);
      if (it.open) put(r.text || (r.body.append(r.text = h("p.words")), r.text), it.text);
      break;
    case "tool": {
      if (!it.live) { put(r.end, `${it.ok ? "" : "failed "}${span(it.ms)}`); node.toggleAttribute("data-bad", !it.ok); }
      if (!it.open) break;
      if (it.arg) block(r, "arg", it.name === "bash" ? "Command" : it.name === "read" ? "File" : "Text", it.arg, ".arg");
      const text = it.out && it.out.length >= (it.tail || "").length ? it.out : it.tail || "";
      block(r, "out", "Output", plain(text).trimEnd() || (it.live ? "No output yet." : "No output."));
      break;
    }
    case "edit": {
      if (!it.open || r.drawn) break;
      r.drawn = true;
      const { box, more } = diffRows(it.patch, LINES);
      r.body.append(h("div.panel.patch", null, box, more > 0 && h("p.s-more", null, `${plural(more, "more line")}. The button with + and − shows all.`)));
      break;
    }
    case "check": {
      node.dataset.status = it.status;
      const word = { run: "runs", pass: "passed", fail: "failed", known: "known" }[it.status] || "";
      if (r.word !== word) { r.word = word; r.end.replaceChildren(it.ms > 0 && it.status !== "run" ? h("span", null, span(it.ms)) : "", h({ pass: "b.chip", known: "b.chip.known", run: "b.chip.run" }[it.status] || "b.chip.bad", { title: it.status === "known" ? "This check fails on the old code too" : null }, word)); }
      if (!it.open) break;
      if (!it.ci && it.command) block(r, "arg", "Command", it.command, ".arg");
      block(r, "out", it.status === "known" ? "Output. This check fails on the old code too" : "Output", plain(it.tail || "").trimEnd() || (it.live ? "No output yet." : "No output."));
      break;
    }
    case "finding": {
      const f = it.f, word = { hard: "hard blocker", soft: "soft blocker" }[f.severity] || "nice-to-have";
      put(r.title, String(f.title || "")); put(r.code, placeOf(f));
      if (r.f !== f) { r.f = f; r.end.replaceChildren(h("b.chip", { "data-severity": f.severity }, word)); r.drawn = false; }
      if (it.open && !r.drawn) { r.drawn = true; r.body.replaceChildren(h("div.finds", null, insideOf(f).filter(Boolean))); }
      break;
    }
    case "card": put(r.end, it.answer ? `You: ${it.answer}` : "Waits for your answer"); node.toggleAttribute("data-asks", !it.answer); break;
  }
}

// The time of a step that still runs.
export function tick(it, now) {
  if (it.live && it.r && it.r.end && !it.ci && it.k !== "check" && it.k !== "say" && now - it.at > 1500) put(it.r.end, span(now - it.at));
}
