// The live view of one job. `Log` keeps the story, `JobView` shows the part that is on screen.
import { h, put, calm, span, money, plural, plain, diffRows, patchFiles, outLink, STAGES, isOver, post, calmMotion } from "./dom.js";
import { play, TICK, POP, PRESS } from "./sfx.js";

const PAGE = 200;            // items added when the user scrolls to an end
const TAIL = 260;            // items kept while the view follows the newest
const MOST = 900;            // items on the page while the user reads
const KEEP = 64 * 1024;      // characters kept for one output
const PEEK = 12;             // lines in the live window

let n = 0;
class Log {
  constructor() { this.items = []; this.calls = new Map(); this.checks = new Map(); this.cards = new Map(); this.stages = {}; this.live = null; this.seq = 0; this.dirty = new Set(); }

  add(it) { it.id = ++n; this.items.push(it); return it; }
  touch(it) { this.dirty.add(it); return it; }
  // The model said something new, so its last thought is complete.
  close(at) { if (this.live) { this.live.live = false; this.live.end = at; this.touch(this.live); this.live = null; } }

  take(e) {
    if (e.seq && e.seq <= this.seq) return;
    if (e.seq) this.seq = e.seq;
    switch (e.type) {
      case "delta": {
        if (!e.text) return;
        if (!this.live || this.live.k !== e.channel) { this.close(e.at); this.live = this.add({ k: e.channel, text: "", live: true, at: e.at }); }
        this.live.text = (this.live.text + e.text).slice(-KEEP);
        return this.touch(this.live);
      }
      case "say": {
        let it = this.live && this.live.k === "say" ? this.live : null;
        this.close(e.at);
        if (!it) it = this.add({ k: "say", at: e.at });
        it.text = e.text; it.live = false;
        return this.touch(it);
      }
      case "stage": {
        this.close(e.at);
        const s = this.stages[e.stage] || (this.stages[e.stage] = { rounds: 0, ms: 0 });
        s.status = e.status;
        if (e.status === "start") { s.start = e.at; s.rounds++; return this.add({ k: "stage", stage: e.stage, round: s.rounds, note: e.note, at: e.at }); }
        if (s.start) s.ms += e.at - s.start;
        s.start = null;
        return this.add({ k: "end", stage: e.stage, ok: e.status === "pass", note: e.note, at: e.at });
      }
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
        let it = this.checks.get(e.name);
        if (!it || e.status === "run") { it = this.add({ k: "check", name: e.name, at: e.at }); this.checks.set(e.name, it); }
        Object.assign(it, { command: e.command, status: e.status, ms: e.ms, tail: e.tail, live: e.status === "run" });
        if (e.status !== "run") this.checks.delete(e.name);
        return this.touch(it);
      }
      case "note": this.close(e.at); return this.add({ k: "note", text: e.text, at: e.at });
      case "card": this.close(e.at); { const it = this.add({ k: "card", card: e.value, at: e.at }); this.cards.set(e.value.id, it); return it; }
      case "answered": {
        const it = this.cards.get(e.card);
        if (!it) return;
        const o = (it.card.options || []).find((x) => x.id === e.choice);
        it.answer = e.text || (o ? o.label : e.choice === "text" ? "a secret" : e.choice);
        return this.touch(it);
      }
    }
  }
}

const lastLines = (text, count) => {
  let i = text.length - (text.endsWith("\n") ? 1 : 0), end = i;
  while (count-- > 0 && i > 0) i = text.lastIndexOf("\n", i - 1);
  return text.slice(i > 0 ? i + 1 : 0, end);
};

// ---- one item

function make(it) {
  const r = (it.r = {});
  const toggle = () => { it.open = !it.open; it.touched = true; paint(it); play(PRESS); };
  let node;
  switch (it.k) {
    case "stage":
      node = h("div.s-stage", null, h("h3", null, it.stage), it.round > 1 && h("span", null, `round ${it.round}`));
      break;
    case "end":
      node = h("div.s-end", null, h(it.ok ? "b.stamp" : "b.stamp.bad", null, `${it.stage} ${it.ok ? "passed" : "failed"}`), it.note && h("span", null, calm(it.note)));
      break;
    case "think":
      r.head = h("button.head", { type: "button", onclick: toggle }, r.title = h("span.title"));
      node = h("div.s-think", null, r.head, r.body = h("p.thought"));
      break;
    case "say": node = r.body = h("p.s-say"); break;
    case "note": node = h("p.s-note", null, it.text); break;
    case "tool":
      r.head = h("button.head", { type: "button", onclick: toggle }, h("span.title", null, calm(it.title)), h("code", null, it.arg), r.end = h("span.end"));
      node = h("div.s-tool", null, r.head, r.out = h("pre.out", { tabIndex: -1 }));
      break;
    case "edit": {
      r.head = h("button.head", { type: "button", onclick: toggle },
        h("span.title", null, calm(it.title || "edits a file")), h("code", null, it.path), h("span.end", null, `+${it.added} −${it.removed}`));
      node = h("div.s-edit", null, r.head, r.body = h("div"));
      break;
    }
    case "check":
      r.head = h("button.head", { type: "button", onclick: toggle }, h("span.title", null, it.name), h("code", null, it.command), r.bar = h("span.bar"), r.end = h("span.end"));
      node = h("div.s-check", null, r.head, r.out = h("pre.out", { tabIndex: -1 }));
      break;
    case "card":
      node = h("div.s-card", null, h("b.stamp", null, it.card.kind === "question" ? "asks you" : "needs you"), h("p", null, it.card.title), r.end = h("p.reply"));
      break;
  }
  it.node = node; it.remake = false;
  paint(it);
  return node;
}

function paint(it) {
  const r = it.r, node = it.node;
  node.toggleAttribute("data-live", !!it.live);
  if (r.head) r.head.setAttribute("aria-expanded", String(!!(it.open || it.live)));
  switch (it.k) {
    case "think": {
      const words = it.words && !it.live ? it.words : (it.words = (it.text.match(/\S+/g) || []).length);
      put(r.title, it.live ? "thinks" : `thought, ${plural(words, "word")}`);
      r.body.hidden = !it.live && !it.open;
      if (!r.body.hidden) { put(r.body, it.open ? it.text : it.text.slice(-420)); r.body.toggleAttribute("data-cut", !it.open && it.text.length > 420); }
      break;
    }
    case "say": put(r.body, it.text); break;
    case "tool": {
      if (!it.live) { put(r.end, `${it.ok ? "ok" : "failed"} ${span(it.ms)}`); node.toggleAttribute("data-bad", !it.ok); }
      const text = it.out && it.out.length >= (it.tail || "").length ? it.out : it.tail || "";
      // Live and failed steps show their last lines. A good step is one line.
      const show = it.open ? "all" : it.live || (!it.ok && !it.touched) ? "peek" : "";
      r.out.hidden = !show || !text;
      r.out.tabIndex = show === "all" ? 0 : -1;
      r.out.dataset.show = show;
      if (!r.out.hidden) put(r.out, show === "all" ? plain(text) : lastLines(plain(text.slice(-6000)), PEEK));
      break;
    }
    case "edit": {
      const want = it.open ? "all" : "some";
      if (r.shown !== want) {
        r.shown = want;
        const { box, more } = diffRows(it.patch, it.open ? 3000 : 18);
        r.body.replaceChildren(box);
        if (more) r.body.append(h("button.more", { type: "button", onclick: () => { it.open = !it.open; paint(it); play(PRESS); } }, it.open ? `${more} more lines in the full diff` : `${plural(more, "more line")}`));
      }
      break;
    }
    case "check": {
      node.dataset.status = it.status;
      const word = { run: "", pass: "pass", fail: "fail", known: "known" }[it.status] || "";
      if (r.word !== word) { r.word = word; r.end.replaceChildren(word && h({ pass: "b.stamp", known: "b.stamp.bad.known" }[it.status] || "b.stamp.bad", { title: it.status === "known" ? "this check fails on the clean code too" : null }, word), word && h("span", null, span(it.ms))); }
      const show = it.open || (it.status === "fail" && !it.touched);
      r.out.hidden = !show || !it.tail;
      if (!r.out.hidden) put(r.out, it.open ? plain(it.tail) : lastLines(plain(it.tail), PEEK));
      break;
    }
    case "card": put(r.end, it.answer ? `you: ${calm(it.answer)}` : "waits for your answer"); break;
  }
}

// ---- the page

export class JobView {
  constructor(root, house) {
    this.root = root; this.house = house; this.id = null; this.log = new Log(); this.a = this.b = 0;
    this.follow = true; this.raf = 0; this.lastY = 0; this.early = [];
    addEventListener("scroll", () => this.scrolled(), { passive: true });
    addEventListener("wheel", (e) => { if (e.deltaY < 0) this.letGo(); }, { passive: true });
    addEventListener("keydown", (e) => { if (/^(PageUp|Home|ArrowUp)$/.test(e.key) && !/^INPUT$/.test(e.target.tagName)) this.letGo(); });
    setInterval(() => this.clock(), 1000);
  }

  async open(job) {
    const same = this.id === job.id;
    this.id = job.id; this.job = job; this.ready = false;
    if (!same) { this.early = []; this.frame(); this.log = new Log(); this.a = this.b = 0; scrollTo(0, 0); }
    this.head();
    const id = job.id;
    let data;
    try {
      const res = await fetch(`api/jobs/${encodeURIComponent(id)}`);
      if (!res.ok) throw 0;
      data = await res.json();
    } catch {
      if (this.id === id && same) this.ready = true;
      else if (this.id === id) this.stream.replaceChildren(h("p.s-note", null, "this job does not load. it will try again."));
      return;
    }
    if (this.id !== id) return;
    if (same) {
      // After a break: add only what is new, so the page does not jump.
      for (const e of data.events) this.log.take(e);
    } else {
      this.follow = !isOver(data.job);
      for (const e of data.events) this.log.take(e);
      const len = this.log.items.length;
      if (this.follow) { this.b = len; this.a = Math.max(0, len - TAIL); } else { this.a = 0; this.b = Math.min(len, PAGE); }
      this.stream.replaceChildren(...this.log.items.slice(this.a, this.b).map(make));
      this.log.dirty.clear();
    }
    this.ready = true;
    for (const e of this.early.splice(0)) this.log.take(e);
    this.update(data.job);
    this.draw();
  }

  close() { this.id = null; }
  // Hold events until `open` has the full list again.
  pause() { this.ready = false; }

  frame() {
    const s = (this.s = {});
    this.stream = h("div.stream");
    s.stages = STAGES.map((name) => ({ name, li: h("li", null, h("span.name", null, name), h("span.time")) }));
    this.root.replaceChildren(
      h("aside.rail", null,
        h("a.home", { href: "#", "aria-label": "factory, all jobs" }, h("span.wordmark", null, "FACTORY")),
        s.drop = h("div.small-drop"),
        h("div.about", null, s.from = h("p.from"), s.title = h("h1")),
        h("ol.stages", { "aria-label": "stages" }, s.stages.map((x) => x.li)),
        h("div.facts", null,
          s.time = h("span"), s.turns = h("span"), s.cost = h("span"),
          s.lines = h("button.lines", { type: "button", onclick: () => this.diff() }), s.model = h("p.model")),
        s.stop = h("button.stop", { type: "button", onclick: () => this.stop() }, "stop")),
      h("div.main", null,
        s.now = h("div.now", null, s.sentence = h("p"), s.more = h("p.after")),
        this.stream,
        s.pulse = h("div.pulse", { "aria-hidden": "true" }, h("i"), h("i"), h("i"))),
      s.newest = h("button.newest", { type: "button", hidden: true, onclick: () => this.catchUp() }, "newest"));
    this.house(s.drop);
  }

  // The job changed: status, numbers, sentence.
  update(job) { if (job.id !== this.id) return; this.job = job; this.head(); }

  head() {
    const s = this.s, j = this.job, over = isOver(j), live = j.status === "working";
    put(s.from, "");
    s.from.replaceChildren(outLink(j.url, `${j.repo} #${j.number}`));
    put(s.title, j.title);
    this.root.dataset.status = j.status;
    const say = { queued: "waits for its turn.", done: "the pull request is open.", failed: "it did not work.", stopped: "you stopped this job." }[j.status] || calm(j.now) + (/[.?]$/.test(j.now) ? "" : ".");
    if (s.sentence.textContent !== say) {
      put(s.sentence, say);
      if (!calmMotion.matches && s.sentence.animate) s.sentence.animate([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "cubic-bezier(.22,1,.36,1)" });
      put(document.getElementById("say-now"), say);
    }
    const key = j.status + j.pr_url + j.error;
    if (s.key !== key) {
      s.key = key;
      s.more.replaceChildren(...[j.status === "done" && j.pr_url && outLink(j.pr_url, "read the pull request", "a.out.go"), j.status === "failed" && j.error && h("span", null, j.error)].filter(Boolean));
    }
    s.stop.hidden = over; s.pulse.hidden = !live;
    put(s.model, j.model || "");
    put(s.turns, plural(j.turns, "turn")); put(s.cost, money(j.cost_usd));
    const files = j.files > 0;
    s.lines.hidden = !files;
    if (files) put(s.lines, `+${j.added} −${j.removed} in ${plural(j.files, "file")}`);
    this.rail(); this.clock();
  }

  rail() {
    const j = this.job, at = STAGES.indexOf(j.stage);
    this.s.stages.forEach(({ name, li }, i) => {
      const st = this.log.stages[name], failed = st && st.status === "fail";
      let state = "later";
      if (j.status === "done" || (st && st.status === "pass" && i !== at) || (i < at && !failed)) state = "past";
      else if (i === at && j.status !== "queued") state = st && st.status === "pass" ? "past" : j.status === "failed" || failed ? "bad" : j.status === "stopped" ? "cut" : "here";
      else if (failed) state = "bad";
      if (li.dataset.state !== state) { li.dataset.state = state; state === "here" ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current"); }
      put(li.lastChild, st && (st.ms || st.start) ? span(st.ms + (st.start && !isOver(j) ? Date.now() - st.start : 0)) : "");
    });
  }

  clock() {
    if (!this.id || !this.s) return;
    const j = this.job;
    put(this.s.time, j.started_at ? span((j.ended_at || Date.now()) - j.started_at) : "not started");
    if (!isOver(j)) this.rail();
    const now = Date.now();
    for (let i = this.b - 1; i >= Math.max(this.a, this.b - 6); i--) {
      const it = this.log.items[i];
      if (it && it.live && it.r && it.r.end && it.k !== "card" && now - it.at > 1500) put(it.r.end, span(now - it.at));
    }
  }

  take(e) {
    if (!this.id || e.job !== this.id) return;
    if (!this.ready) { this.early.push(e); return; }
    this.log.take(e);
    // A busy agent is a quiet tick. A new step is a soft pop.
    if (e.type === "tool") play(POP, 0.8);
    else if (e.type === "delta" || e.type === "tool_out") { if (Math.random() < 0.35) play(TICK, 0.35); }
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); });
  }

  draw() {
    if (!this.id || !this.ready) return;
    const items = this.log.items;
    for (const it of this.log.dirty) {
      if (!it.node || !it.node.isConnected) continue;
      if (it.remake) { const old = it.node; old.replaceWith(make(it)); } else paint(it);
    }
    this.log.dirty.clear();
    const room = this.follow ? Infinity : this.a + MOST;
    if (this.b < items.length && this.b < room) {
      // After a flood, jump to the tail. Do not build rows that nobody sees.
      if (this.follow && items.length - this.b > TAIL) { this.stream.replaceChildren(); this.a = this.b = items.length - TAIL; }
      const end = Math.min(items.length, room), few = end - this.b < 12, f = document.createDocumentFragment();
      for (; this.b < end; this.b++) { const node = make(items[this.b]); if (few) node.classList.add("in"); f.append(node); }
      this.stream.append(f);
    }
    if (this.follow) {
      while (this.b - this.a > TAIL + 60) { const it = items[this.a++]; it.node.remove(); it.node = it.r = null; if (it.k === "edit") it.shown = null; }
      scrollTo(0, document.documentElement.scrollHeight);
      this.lastY = scrollY;
    }
    this.hint();
  }

  hint() {
    const more = this.log.items.length - this.b;
    this.s.newest.hidden = this.follow || (isOver(this.job) && !more) || !this.log.items.length;
    put(this.s.newest, more > 0 ? `newest, ${more} more` : "newest");
  }

  letGo() {
    if (!this.id || !this.follow || document.documentElement.scrollHeight <= innerHeight + 4) return;
    this.follow = false; this.hint();
  }

  catchUp() {
    const len = this.log.items.length;
    if (this.b < len) { this.stream.replaceChildren(); this.a = this.b = Math.max(0, len - TAIL); }
    this.follow = true; this.draw(); play(PRESS);
  }

  scrolled() {
    if (!this.id || !this.ready) return;
    const y = scrollY, left = document.documentElement.scrollHeight - innerHeight - y, up = y < this.lastY - 2;
    this.lastY = y;
    if (this.follow) { if (up && left > 60) this.letGo(); return; }
    if (left < 6 && !up) {
      if (this.b >= this.log.items.length) { if (!isOver(this.job)) this.follow = true; }
      else this.grow();
      this.hint();
    } else if (y < 400 && this.a > 0 && up) this.earlier();
  }

  grow() {
    const items = this.log.items, end = Math.min(items.length, this.b + PAGE), f = document.createDocumentFragment();
    for (; this.b < end; this.b++) f.append(make(items[this.b]));
    this.stream.append(f);
  }

  earlier() {
    const items = this.log.items, start = Math.max(0, this.a - PAGE), f = document.createDocumentFragment(), root = document.documentElement;
    for (let i = start; i < this.a; i++) f.append(make(items[i]));
    this.a = start;
    const before = root.scrollHeight, y = scrollY;
    this.stream.style.overflowAnchor = "none";
    this.stream.prepend(f);
    scrollTo(0, y + root.scrollHeight - before);
    this.stream.style.overflowAnchor = "";
    this.lastY = scrollY;
  }

  async stop() {
    const b = this.s.stop;
    if (!b.dataset.sure) {
      b.dataset.sure = "1"; put(b, "stop this job?"); play(PRESS);
      setTimeout(() => { delete b.dataset.sure; put(b, "stop"); }, 3500);
      return;
    }
    delete b.dataset.sure; put(b, "stops"); b.disabled = true; play(PRESS);
    try { await post("api/stop", { job: this.id }); } catch (e) { put(b, calm(e.message)); }
    setTimeout(() => { b.disabled = false; put(b, "stop"); }, 2500);
  }

  async diff() {
    play(PRESS);
    const id = this.id, body = h("div.files", null, h("p.s-note", null, "loads the change."));
    const d = h("dialog.whole", { "aria-label": "the whole change", onclose: () => d.remove() },
      h("div.whole-head", null, h("h2", null, "the change"), h("button", { type: "button", onclick: () => d.close() }, "close")), body);
    document.body.append(d); d.showModal();
    try {
      const res = await fetch(`api/jobs/${encodeURIComponent(id)}/diff`);
      if (!res.ok) throw 0;
      const files = patchFiles(await res.text());
      let left = 12000;
      body.replaceChildren(...files.map((f) => {
        const { box, more } = diffRows(f.patch, left);
        left = Math.max(0, left - box.childElementCount);
        return h("section.file", null, h("div.file-name", null, h("h3", null, f.path), h("p", null, `+${f.added} −${f.removed}${f.gone ? ", removed" : ""}`)), h("div", null, box, more > 0 && h("p.s-note", null, `${more} more lines are not shown.`)));
      }));
      if (!files.length) body.replaceChildren(h("p.s-note", null, "no change yet."));
    } catch { body.replaceChildren(h("p.s-note", null, "the change does not load. try again.")); }
  }
}
