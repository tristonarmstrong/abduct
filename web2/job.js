// The live view of one job. `Log` keeps the story, `JobView` shows the part that is on screen.
import { h, put, span, money, plural, plain, diffRows, patchFiles, outLink, STAGES, isOver, post, calmMotion } from "./dom.js";
import { play, PRESS } from "./sfx.js";

const PAGE = 200;            // items added when the user scrolls to an end
const TAIL = 260;            // items kept while the view follows the newest
const MOST = 900;            // items on the page while the user reads
const KEEP = 64 * 1024;      // characters kept for one output
const PEEK = 12;             // lines in the live window

let n = 0;
const isJson = (t) => /^\s*($|\{|```)/.test(t);
class Log {
  constructor() { this.items = []; this.calls = new Map(); this.checks = new Map(); this.cards = new Map(); this.stages = {}; this.live = null; this.seq = 0; this.stage = this.answer = ""; this.dirty = new Set(); }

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
      case "stage": {
        this.close(e.at); this.stage = e.stage; this.answer = "";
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
        const ci = e.where === "ci", key = (ci ? "ci " : "box ") + e.name;
        let it = this.checks.get(key);
        // CI is asked again and again, so a check that still runs keeps its line.
        if (it && ci && e.status === "run") return this.touch(it);
        if (!it || e.status === "run") { it = this.add({ k: "check", ci, name: e.name, at: e.at }); this.checks.set(key, it); }
        Object.assign(it, { command: e.command, status: e.status, ms: e.ms, tail: e.tail, live: e.status === "run" });
        if (e.status !== "run") this.checks.delete(key);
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

// The height of the goo is the stage. The marks beside the pod have equal steps, and the goo rises to its mark:
// its surface at level l is at .83 - .86 l + .17 l².
const markAt = (i) => .785 - i * (.61 / (STAGES.length - 1));
export function levelOf(j) {
  if (j.status === "done") return .97;
  if (j.status === "queued" && !j.pr_url) return .07;
  return Math.max(.08, (.86 - Math.sqrt(.7396 - .68 * (.83 - markAt(Math.max(0, STAGES.indexOf(j.stage)))))) / .34);
}

export const prNo = (j) => ((j.pr_url || "").match(/\/pull\/(\d+)/) || [])[1] || "";
const brief = (ms) => ms < 60000 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s` : ms < 3600000 ? `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}` : span(ms);

// ---- one item

const NS = "http://www.w3.org/2000/svg";
function icon(name) {
  const s = document.createElementNS(NS, "svg"), u = document.createElementNS(NS, "use");
  s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u);
  return s;
}
const TOOL_ICON = { bash: "run", read: "read", edit: "edit", ask: "ask", done: "check" };
const STAGE_SAY = { read: "Read", setup: "Set up", work: "Work", check: "Check", review: "Review", ship: "Ship", watch: "Watch" };
const FEW = 7;               // a thought with fewer words says nothing

function make(it) {
  const r = (it.r = {});
  const toggle = () => { it.open = !it.open; it.touched = true; paint(it); play(PRESS, { loud: .7 }); };
  const head = (glyph, ...kids) => (r.head = h("button.head", { type: "button", onclick: toggle }, r.icon = icon(glyph), ...kids));
  let node;
  switch (it.k) {
    case "stage": node = h("h2.s-stage", null, STAGE_SAY[it.stage] || it.stage, it.round > 1 && h("small", null, `Round ${it.round}`)); break;
    // CI did not like it: no alarm, he goes back to work.
    case "end": node = h("p.s-end", null, h(it.ok ? "b.chip" : it.stage === "watch" ? "b.chip.known" : "b.chip.bad", null, it.ok ? "passed" : it.stage === "watch" ? "back to work" : "failed"), h("span", null, [STAGE_SAY[it.stage] || it.stage, it.note].filter(Boolean).join(". "))); break;
    case "think": node = h("div.s-think", null, head("think", r.title = h("span.title")), r.body = h("p.thought")); break;
    case "say": node = r.body = h("p.s-say"); break;
    case "note": node = h("p.s-note", null, it.text); break;
    case "tool": node = h("div.s-tool", null, head(TOOL_ICON[it.name] || "run", h("span.title", null, it.title), h("code", null, it.arg), r.end = h("span.end")), r.out = h("pre.out", { tabIndex: -1 })); break;
    case "edit": node = h("div.s-edit", null, head("edit", h("span.title", null, it.title || "Edits a file"), h("code", null, it.path), h("span.end", null, h("i.plus", null, `+${it.added}`), " ", h("i.minus", null, `−${it.removed}`))), r.body = h("div.panel.patch")); break;
    case "check": node = h(it.ci ? "div.s-check.ci" : "div.s-check", null, head(it.ci ? "orbit" : "run", h("span.title", null, it.name), h("code", null, it.ci ? "on GitHub" : it.command), r.end = h("span.end")), r.out = h("pre.out", { tabIndex: -1 })); break;
    case "card": node = h("div.s-card", null, icon("ask"), h("p", null, it.card.title), r.end = h("p.reply")); break;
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
      const words = it.words && !it.live ? it.words : (it.words = it.text.length > 4000 ? Math.round(it.text.length / 5.5) : (it.text.match(/\S+/g) || []).length);
      put(r.title, it.live ? "Thinks" : `Thought, ${plural(words, "word")}`);
      node.hidden = words < FEW;
      r.body.hidden = !it.live && !it.open;
      if (!r.body.hidden) { put(r.body, it.open ? it.text : it.text.slice(-420)); r.body.toggleAttribute("data-cut", !it.open && it.text.length > 420); }
      break;
    }
    case "say": put(r.body, it.text); break;
    case "tool": {
      if (!it.live) { put(r.end, `${it.ok ? "" : "failed "}${span(it.ms)}`); node.toggleAttribute("data-bad", !it.ok); }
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
        if (more) r.body.append(h("button.quiet.more", { type: "button", onclick: () => { it.open = !it.open; paint(it); play(PRESS); } }, it.open ? `${more} more lines in the full change` : `${plural(more, "more line")}`));
      }
      break;
    }
    case "check": {
      node.dataset.status = it.status;
      const word = { run: it.ci ? "runs" : "", pass: "passed", fail: "failed", known: "known" }[it.status] || "";
      if (r.word !== word) { r.word = word; r.end.replaceChildren(word && it.ms > 0 ? h("span", null, span(it.ms)) : "", word && h({ pass: "b.chip", known: "b.chip.known", run: "b.chip.run" }[it.status] || "b.chip.bad", { title: it.status === "known" ? "This check fails on the clean code too" : null }, word)); }
      const show = it.open || (it.status === "fail" && !it.touched);
      r.out.hidden = !show || !it.tail;
      if (!r.out.hidden) put(r.out, it.open ? plain(it.tail) : lastLines(plain(it.tail), PEEK));
      break;
    }
    case "card": put(r.end, it.answer ? `You: ${it.answer}` : "Waits for your answer"); node.toggleAttribute("data-open", !it.answer); break;
  }
}

// ---- the page

export class JobView {
  constructor(root, frame = requestAnimationFrame) {
    this.root = root; this.onFrame = frame; this.spots = {}; this.id = null; this.log = new Log(); this.a = this.b = 0;
    this.follow = true; this.raf = 0; this.lastY = 0; this.early = []; this.drawn = 0;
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
      else if (this.id === id) this.stream.replaceChildren(h("p.s-note", null, "This job does not load. I try again."));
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
    s.stages = STAGES.map((name, i) => { const li = h("li", null, h("i"), h("span.name", null, STAGE_SAY[name]), h("span.time")); li.style.top = markAt(i) * 100 + "%"; return { name, li }; });
    this.root.replaceChildren(
      h("div.main", null,
        h("div.about", null, s.from = h("p.from"), s.title = h("h1")),
        s.now = h("div.nowbar", null, s.dot = h("i.dot", { "aria-hidden": "true" }), s.sentence = h("p"), s.more = h("p.after")),
        this.stream),
      h("aside.side", null,
        h("div.gauge", null, this.vessel = h("div.vessel"), h("ol.stages", { "aria-label": "Stages" }, s.stages.map((x) => x.li))),
        h("dl.facts", null,
          h("div", null, h("dt", null, "Time"), s.time = h("dd")), h("div", null, h("dt", null, "Cost"), s.cost = h("dd")),
          h("div", null, h("dt", null, "Turns"), s.turns = h("dd")), h("div", null, h("dt", null, "Model"), s.model = h("dd"))),
        h("div.acts", null,
          s.lines = h("button.btn.ghost.lines", { type: "button", onclick: () => this.diff() }, h("i.plus"), h("i.minus"), h("span")),
          s.stop = h("button.btn.ghost.stop", { type: "button", onclick: () => this.stop() }, "Stop")),
        h("div.corner", null, this.spots.ufo = h("i.spot.c-ufo"), this.spots.bed = h("i.spot.c-bed"), this.spots.alien = h("i.spot.c-alien"))),
      s.newest = h("button.btn.newest", { type: "button", hidden: true, onclick: () => this.catchUp() }, "Newest"));
  }

  // The link to the pull request, for the UFO.
  prLink() { return this.s.more.querySelector("a"); }

  // The job changed: status, numbers, sentence.
  update(job) { if (job.id !== this.id) return; this.job = job; this.head(); }

  head() {
    const s = this.s, j = this.job, over = isOver(j);
    s.from.replaceChildren(outLink(j.url, `${j.repo} #${j.number}`));
    put(s.title, j.title);
    this.root.dataset.status = j.status;
    const dot = (t) => t + (/[.?…]$/.test(t) ? "" : ".");
    // After a watch, `now` says how it ended.
    const say = { queued: j.pr_url ? "CI failed. I repair it when the line is free." : "I start this when the line is free.", done: j.stage === "watch" && j.now ? dot(j.now) : "The pull request is ready.", failed: "This did not work.", stopped: "You stopped this job.", watching: j.now ? "" : "The pull request is open. I watch its checks." }[j.status] || dot(j.now || "");
    if (s.sentence.textContent !== say) {
      put(s.sentence, say);
      if (!calmMotion.matches && s.sentence.animate) s.sentence.animate([{ opacity: 0, transform: "translateY(5px)" }, { opacity: 1, transform: "none" }], { duration: 160, easing: "cubic-bezier(.22,1,.36,1)" });
      put(document.getElementById("say-now"), say);
    }
    const key = j.status + j.pr_url + j.error;
    if (s.key !== key) {
      s.key = key;
      // The link shows as soon as the pull request is open. While he works on it again, the link is quiet.
      const big = j.status === "done" || j.status === "watching", go = j.pr_url && outLink(j.pr_url, big ? "Read the pull request" : `Pull request #${prNo(j)}`, big ? "a.btn" : "a.quiet");
      s.more.replaceChildren(...[go, j.status === "failed" && j.error && h("span", null, j.error)].filter(Boolean));
    }
    s.stop.hidden = over;
    put(s.model, (j.model || "").replace(/^deepseek-/, "")); put(s.turns, String(j.turns)); put(s.cost, money(j.cost_usd));
    s.lines.hidden = !(j.files > 0);
    if (j.files > 0) { const [p, m, f] = s.lines.children; put(p, `+${j.added}`); put(m, `−${j.removed}`); put(f, plural(j.files, "file")); }
    this.rail(); this.clock();
  }

  rail() {
    const j = this.job, at = STAGES.indexOf(j.stage);
    this.s.stages.forEach(({ name, li }, i) => {
      const st = this.log.stages[name], failed = st && st.status === "fail" && name !== "watch";
      let state = "later";
      if (j.status === "done" || (st && st.status === "pass" && i !== at) || (i < at && !failed)) state = "past";
      else if (i === at && j.status === "queued" && j.pr_url) state = "again";
      else if (i === at && j.status !== "queued") state = st && st.status === "pass" ? "past" : j.status === "failed" || failed ? "bad" : j.status === "stopped" ? "cut" : "here";
      else if (failed) state = "bad";
      else if (st && st.status === "fail") state = "again";
      if (li.dataset.state !== state) { li.dataset.state = state; state === "here" ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current"); }
      put(li.lastElementChild, st && (st.ms || st.start) ? brief(st.ms + (st.start && !isOver(j) ? Date.now() - st.start : 0)) : "");
    });
  }

  clock() {
    if (!this.id || !this.s || document.hidden) return;
    const j = this.job;
    put(this.s.time, j.started_at ? span((j.ended_at || Date.now()) - j.started_at) : "none");
    if (!isOver(j)) this.rail();
    const now = Date.now();
    for (let i = this.b - 1; i >= Math.max(this.a, this.b - 6); i--) {
      const it = this.log.items[i];
      if (it && it.live && it.r && it.r.end && it.k !== "card" && !it.ci && now - it.at > 1500) put(it.r.end, span(now - it.at));
    }
  }

  take(e) {
    if (!this.id || e.job !== this.id) return;
    if (!this.ready) { this.early.push(e); return; }
    this.log.take(e);
    if (e.type === "tool" || e.type === "edit" || e.type === "check") this.beat();
    // Words come faster than anyone reads them. 10 times each second is smooth, and costs a sixth.
    if (this.raf) return;
    const rest = this.drawn + 90 - performance.now(), go = () => { this.raf = -1; this.onFrame(() => { this.raf = 0; this.drawn = performance.now(); this.draw(); }); };
    if (rest > 4) this.raf = setTimeout(go, rest); else go();
  }

  // One ring around the dot for each real step. It is on or off: an animation here would draw the page 60 times each second.
  beat() {
    const now = performance.now(), dot = this.s.dot; if (now - (this.beatAt || 0) < 700 || document.hidden) return; this.beatAt = now;
    dot.toggleAttribute("data-beat", true); setTimeout(() => dot.toggleAttribute("data-beat", false), 280);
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
    put(this.s.newest, more > 0 ? `Newest, ${more} more` : "Newest");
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
      b.dataset.sure = "1"; put(b, "Stop this job?"); play(PRESS);
      setTimeout(() => { delete b.dataset.sure; put(b, "Stop"); }, 3500);
      return;
    }
    delete b.dataset.sure; put(b, "Stops"); b.disabled = true; play(PRESS);
    try { await post("api/stop", { job: this.id }); } catch (e) { put(b, e.message); }
    setTimeout(() => { b.disabled = false; put(b, "Stop"); }, 2500);
  }

  async diff() {
    play(PRESS);
    const id = this.id, body = h("div.files", null, h("p.s-note", null, "I get the change."));
    const d = h("dialog.whole", { "aria-label": "The whole change", onclose: () => d.remove() },
      h("div.whole-head", null, h("h2", null, "The whole change"), h("button.btn.ghost", { type: "button", onclick: () => d.close() }, "Close")), body);
    document.body.append(d); d.showModal();
    try {
      const res = await fetch(`api/jobs/${encodeURIComponent(id)}/diff`);
      if (!res.ok) throw 0;
      const files = patchFiles(await res.text());
      let left = 12000;
      body.replaceChildren(...files.map((f) => {
        const { box, more } = diffRows(f.patch, left);
        left = Math.max(0, left - box.childElementCount);
        return h("section.panel.file", null, h("div.file-name", null, h("h3", null, f.path), h("p", null, h("i.plus", null, `+${f.added}`), " ", h("i.minus", null, `−${f.removed}`), f.gone ? " removed" : "")), box, more > 0 && h("p.s-note", null, `${more} more lines are not here.`));
      }));
      if (!files.length) body.replaceChildren(h("p.s-note", null, "No change yet."));
    } catch { body.replaceChildren(h("p.s-note", null, "The change does not load. Close this and try again.")); }
  }
}
