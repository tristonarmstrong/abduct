// The story of a job: events become steps. Only data here, no page. A step knows its visit (see stages.js).
import { Track } from "./stages.js";

const KEEP = 64 * 1024;      // characters kept for one output
const isJson = (t) => /^\s*($|\{|```)/.test(t);
let n = 0;

export class Log {
  constructor() { this.items = []; this.track = new Track(); this.calls = new Map(); this.checks = new Map(); this.cards = new Map(); this.live = null; this.findings = new Map(); this.verdict = null; this.seq = 0; this.stage = this.answer = ""; this.dirty = new Set(); }

  add(it) { it.id = ++n; it.visit = Math.max(0, this.track.visits.length - 1); this.items.push(it); return it; }
  touch(it) { this.dirty.add(it); return it; }
  // The model said something new, so its last thought is complete.
  close(at) { if (this.live) { this.live.live = false; this.live.end = at; this.touch(this.live); this.live = null; } }

  take(e) {
    if (e.seq && e.seq <= this.seq) return;
    if (e.seq) this.seq = e.seq;
    switch (e.type) {
      case "delta": {
        if (!e.text) return;
        // The reviewer answers in JSON for the program. The end of the stage says the same in words.
        if (this.stage === "review" && e.channel === "say") { this.answer += e.text; if (isJson(this.answer)) return; }
        if (!this.live || this.live.k !== e.channel) { this.close(e.at); this.live = this.add({ k: e.channel, text: "", live: true, at: e.at }); }
        this.live.text = (this.live.text + e.text).slice(-KEEP);
        return this.touch(this.live);
      }
      case "say": {
        this.answer = "";
        if (this.stage === "review" && isJson(e.text)) return this.close(e.at);
        let it = this.live && this.live.k === "say" ? this.live : null;
        this.close(e.at);
        if (!it) it = this.add({ k: "say", at: e.at });
        it.text = e.text; it.live = false;
        return this.touch(it);
      }
      case "stage": this.close(e.at); this.stage = e.stage; this.answer = ""; return this.track.take(e);
      case "tool": {
        this.close(e.at);
        const it = this.add({ k: "tool", name: e.name, title: e.title, arg: e.arg, out: "", live: true, at: e.at });
        this.calls.set(e.call, it);
        return it;
      }
      case "tool_out": {
        const it = this.calls.get(e.call);
        if (!it) return;
        it.out = (it.out + e.text).slice(-KEEP);
        return this.touch(it);
      }
      case "tool_end": {
        const it = this.calls.get(e.call);
        if (!it) return;
        it.live = false; it.ok = e.ok; it.ms = e.ms; it.tail = e.tail;
        this.calls.delete(e.call);
        return this.touch(it);
      }
      case "edit": {
        this.close(e.at);
        // The edit takes the place of its tool line.
        const tool = this.calls.get(e.call), last = this.items[this.items.length - 1];
        if (tool && tool === last && !tool.out) { Object.assign(tool, { k: "edit", path: e.path, added: e.added, removed: e.removed, patch: e.patch, remake: true }); return this.touch(tool); }
        return this.add({ k: "edit", path: e.path, added: e.added, removed: e.removed, patch: e.patch, at: e.at });
      }
      case "check": {
        this.close(e.at);
        const ci = e.where === "ci", key = (ci ? "ci " : "box ") + e.name;
        let it = this.checks.get(key);
        // CI is asked again and again, so a check that still runs keeps its line.
        if (it && ci && e.status === "run") return this.touch(it);
        if (!it || e.status === "run") { it = this.add({ k: "check", ci, name: e.name, at: e.at }); this.checks.set(key, it); }
        Object.assign(it, { command: e.command, status: e.status, ms: e.ms, tail: e.tail, live: e.status === "run" });
        if (e.status !== "run") this.checks.delete(key);
        return this.touch(it);
      }
      case "shots": this.close(e.at); return this.add({ k: "shots", job: e.job, views: Array.isArray(e.views) ? e.views : [], at: e.at });
      // The same id is the same finding with new facts, so its line stays where it is.
      case "finding": {
        if (!e.value || !e.value.id) return;
        let it = this.findings.get(e.value.id);
        if (it) { it.f = e.value; return this.touch(it); }
        this.close(e.at); it = this.add({ k: "finding", f: e.value, at: e.at }); this.findings.set(e.value.id, it);
        return it;
      }
      case "verdict": this.close(e.at); return (this.verdict = this.add({ k: "verdict", verdict: e.verdict, text: e.text || "", not_tested: e.not_tested || "", commit: e.commit || "", at: e.at }));
      case "note": this.close(e.at); return this.add({ k: "note", text: e.text, at: e.at });
      case "card": { this.close(e.at); const it = this.add({ k: "card", card: e.value, at: e.at }); this.cards.set(e.value.id, it); return it; }
      case "answered": {
        const it = this.cards.get(e.card);
        if (!it) return;
        const o = (it.card.options || []).find((x) => x.id === e.choice);
        it.answer = e.text || (o ? o.label : e.choice === "text" ? "a secret" : e.choice);
        return this.touch(it);
      }
    }
  }

  // The newest screenshots, or undefined.
  get shots() { return this.items.findLast((it) => it.k === "shots"); }

  // The review as the page shows it. The card has the last word, because it is what the user decides about.
  get review() {
    const card = [...this.cards.values()].findLast((it) => it.card.review), r = card && card.card.review, v = this.verdict;
    const findings = r && Array.isArray(r.findings) ? r.findings : [...this.findings.values()].map((it) => it.f);
    if (!r && !v) return findings.length ? { verdict: "", text: "", not_tested: "", findings } : null;
    return { verdict: (r || v).verdict, text: (card && card.card.body) || (v ? v.text : ""), not_tested: (r || v).not_tested || "", findings };
  }

  // The last actions that ended, oldest first.
  // `but`: the sentence that the page shows already.
  acts(count, but = "") {
    const out = [], same = oneLine(but);
    for (let i = this.items.length - 1; i >= 0 && out.length < count; i--) { const a = actOf(this.items[i]); if (a && (out.length || a.text !== same)) out.unshift({ id: this.items[i].id, ...a }); }
    return out;
  }
}

const oneLine = (t) => String(t || "").trim().split("\n")[0].trim().replace(/[:.]$/, "");
const DOES = { bash: "Runs a command", read: "Reads a file", edit: "Edits a file" };
export const titleOf = (it) => oneLine(it.title) || DOES[it.k === "edit" ? "edit" : it.name] || "Takes a step";

// One finished step in plain words: never a command, a thought or an output. null: it says nothing at this level.
export function actOf(it) {
  if (it.live) return null;
  switch (it.k) {
    case "tool": return it.name === "ask" || it.name === "done" ? null : { kind: it.ok === false ? "fail" : it.name === "read" ? "read" : "run", text: titleOf(it) + (it.ok === false ? ": failed" : "") };
    case "edit": return { kind: "edit", text: titleOf(it) };
    case "check": return { pass: { kind: "pass", text: `${it.name} passed` }, fail: { kind: "fail", text: `${it.name} failed` }, known: { kind: "ask", text: `${it.name} fails on the old code too` } }[it.status] || null;
    case "shots": return { kind: "pass", text: "Took the screenshots" };
    case "note": return oneLine(it.text) ? { kind: "run", text: oneLine(it.text) } : null;
    case "card": return it.answer ? { kind: "ask", text: `You answered: ${oneLine(it.answer)}` } : { kind: "ask", text: oneLine(it.card.title) };
  }
  return null;
}

// The address of a screenshot. Only file names that Abduct makes are good.
export const shotUrl = (job, file) => /^\d+-\d+-(before|after)\.png$/.test(file || "") ? `api/jobs/${encodeURIComponent(job)}/shots/${file}` : "";

// All pictures in the order of the page. A view that looks the same has one picture.
export function shotList(it) {
  const out = [];
  for (const v of it.views) for (const [when, file] of [["Before", v.same ? "" : v.before], ["After", v.after]]) {
    const url = shotUrl(it.job, file);
    if (url) out.push({ url, caption: v.caption, when: v.same ? "Before and after" : when });
  }
  return out;
}
