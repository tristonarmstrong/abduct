// The page of one job. Level 1 is the lab: seven pods (five for a code review), one sentence, the last actions. Level 2 is one stage (or the log), step by step.
// Level 3 is the complete change. `Log` keeps the story, stages.js says what the pods show, the stage paints them.
import { h, put, span, money, plural, diffRows, patchFiles, outLink, post, calmMotion } from "./dom.js";
import { STAGES, NAMES, VERDICTS, stagesOf, isReview, nameOf, isOver, labOf, moveOf, noteOf, hearOf, sentenceOf, timeOf, foundOf, foundText } from "./stages.js";
import { Log } from "./log.js";
import { Findings, countOf } from "./review.js";
import { icon, make, paint, tick } from "./rows.js";
import { play, PRESS } from "./sfx.js";

const MANY = 300;            // steps of one round on the page at first

export const prNo = (j) => ((j.pr_url || "").match(/\/pull\/(\d+)/) || [])[1] || "";
const brief = (ms) => ms < 60000 ? `${Math.floor(ms / 1000)} s` : ms < 3600000 ? `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}` : span(ms);
const long = (ms) => ms < 60000 ? `${Math.floor(ms / 1000)} s` : span(Math.floor(ms / 1000) * 1000);
const rise = (node, y = 5) => { if (!calmMotion.matches && node.animate) node.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(.22,1,.36,1)" }); };

export class JobView {
  constructor(root, frame = requestAnimationFrame) {
    this.root = root; this.onFrame = frame; this.spots = {}; this.id = null; this.log = new Log(); this.lab = null; this.part = ""; this.stages = STAGES;
    this.raf = 0; this.early = []; this.drawn = 0; this.follow = false; this.lastY = 0;
    addEventListener("scroll", () => this.scrolled(), { passive: true });
    setInterval(() => this.clock(), 1000);
  }

  async open(job) {
    const same = this.id === job.id;
    this.id = job.id; this.job = job; this.ready = false;
    if (!same) { this.early = []; this.log = new Log(); this.lab = null; this.part = ""; this.stages = stagesOf(job); this.frame(); scrollTo(0, 0); }
    this.head();
    const id = job.id;
    let data;
    try {
      const res = await fetch(`api/jobs/${encodeURIComponent(id)}`);
      if (!res.ok) throw 0;
      data = await res.json();
    } catch {
      if (this.id !== id) return;
      if (same) this.ready = true; else put(this.s.trouble, "The steps of this job do not load. I try again.");
      return;
    }
    if (this.id !== id) return;
    // After a break, the log takes only what is new, so the page does not jump.
    for (const e of data.events) this.log.take(e);
    this.ready = true; put(this.s.trouble, "");
    for (const e of this.early.splice(0)) this.log.take(e);
    this.update(data.job);
    this.draw();
    if (this.onReady) this.onReady();
  }

  close() { this.id = null; this.lab = null; this.show(""); }
  // Hold events until `open` has the full list again.
  pause() { this.ready = false; }

  // ---- the parts of the page

  frame() {
    const s = (this.s = {});
    const lines = () => h("button.btn.ghost.lines", { type: "button", hidden: true, onclick: () => this.diff() }, h("i.plus"), h("i.minus"), h("span"));
    s.ol = h("ol"); this.makeCells();
    this.root.replaceChildren(
      h("div.about", null,
        s.from = h("p.from"), s.title = h("h1"),
        s.now = h("p.saying"), s.why = h("p.why", { hidden: true }),
        h("p.facts", null, s.where = h("b"), s.round = h("span"), s.found = h("span"), s.time = h("span"), s.cost = h("span"), s.model = h("span")),
        s.doing = h("ul.doing", { "aria-label": "The last actions" }),
        h("div.acts", null, s.read = h("a.btn.read", { hidden: true, href: `#${encodeURIComponent(this.id)}/report` }, "Read the review"), s.pr = h("span.link", { hidden: true }), s.lines = lines(),
          s.stop = h("button.btn.ghost.stop", { type: "button", onclick: () => this.stop() }, "Stop"),
          s.all = h("a.quiet", { href: `#${encodeURIComponent(this.id)}/log` }, "Show the log"),
          s.shots = h("a.quiet", { hidden: true, href: `#${encodeURIComponent(this.id)}/ship` }, "Show the screenshots")),
        s.trouble = h("p.trouble", { role: "status" })),
      h("nav.lab", { "aria-label": "Stages" }, s.back = h("a.btn.ghost.back", { href: `#${encodeURIComponent(this.id)}` }, icon("back"), "Back to the lab"), s.ol),
      s.detail = h("section.detail", { hidden: true, "aria-label": "Details" },
        h("div.top", null, s.back2 = h("a.btn.ghost.back", { href: `#${encodeURIComponent(this.id)}` }, icon("back"), "Back to the lab"), s.of = h("p.from")),
        h("div.name", null, s.head = h("h2", { tabIndex: -1 }), s.lines2 = lines()), s.sum = h("p.facts"), s.review = h("div.report", { hidden: true }), s.list = h("div.steps")),
      this.spots.ufo = h("i.spot.c-ufo"), this.spots.bed = h("i.spot.c-bed"), this.spots.alien = h("i.spot.c-alien"), this.spots.ledge = h("i.spot.c-ledge"),
      s.newest = h("button.btn.newest", { type: "button", hidden: true, onclick: () => this.catchUp() }, "Newest"));
    this.root.dataset.level = "1"; s.newest.hidden = true;
  }

  makeCells() {
    this.s.cells = this.stages.map((stage) => {
      const c = { stage, glass: h("span.vat"), name: h("b", null, NAMES[stage]), time: h("span.time"), note: h("span.note") };
      c.say = h("span.say", { "aria-hidden": "true" }, c.name, c.time, c.note);
      c.node = h("a.cell", { href: `#${encodeURIComponent(this.id)}/${stage}` }, c.glass, c.say);
      c.li = h("li", null, c.node);
      return c;
    });
    this.s.ol.replaceChildren(...this.s.cells.map((c) => c.li)); this.s.labKey = "";
  }

  // The glass of the current stage.
  get vat() { return this.s.cells[this.lab ? this.lab.at : 0].glass; }
  podOf(stage) { return `${this.id}/${stage}`; }
  get pod() { return this.podOf(this.stages[this.lab ? this.lab.at : 0]); }

  // The pods for the stage of the page, and the tubes between them.
  pods() {
    const L = this.lab, all = !L.done ? null : { state: "done", level: .62, heat: .1 };
    const LOOK = { later: ["later", 0, 0], skip: ["later", 0, 0], back: ["past", 0, 0], past: ["past", .24, 0], now: ["working", .8, .6], watch: ["watching", .8, .2], ask: ["waiting", .8, .3], again: ["queued", .4, 0], bad: ["failed", .8, .06], cut: ["stopped", .5, 0] };
    return L.nodes.map((n, i) => { const [state, level, heat] = n.state === "again" && n.stage === "watch" ? ["again", .4, 0] : LOOK[n.state]; return { id: this.podOf(n.stage), as: i === L.at ? this.id : null, node: this.s.cells[i].glass, cool: L.review, ...(all && n.state === "past" ? all : { state, level, heat }) }; });
  }
  tubes() {
    const L = this.lab;
    return { cool: L.review, ids: this.stages.map((s) => this.podOf(s)), column: getComputedStyle(this.root).getPropertyValue("--column").trim() === "1", open: L.open, faint: L.fresh ? .75 : 1,
      back: L.review ? [] : ["check", "review", "watch"].map((s) => ({ from: this.podOf(s), to: this.podOf("work"), used: L.sent.includes(s) })) };
  }

  // The job changed. Gives the way of the goo, if the job went to a different stage while the user looks.
  update(job) {
    if (job.id !== this.id) return null;
    const was = this.lab, live = this.ready;
    this.job = job;
    // "Fix these": the review becomes work, so the lab gets the seven pods. The page of a stage of the review closes.
    if (this.stages !== stagesOf(job)) {
      this.stages = stagesOf(job); this.makeCells();
      if (this.part && this.part !== "log") location.hash = encodeURIComponent(this.id);
    }
    this.head();
    const m = live && was && moveOf(was, this.lab);
    return m ? { from: this.podOf(m.from), to: this.podOf(m.to), back: m.back } : null;
  }

  // ---- level 1

  head() {
    const s = this.s, j = this.job, L = this.shape();
    const from = `${j.repo} #${j.number}`;
    if (s.key0 !== j.url + from) { s.key0 = j.url + from; s.from.replaceChildren(outLink(j.url, from)); s.of.replaceChildren(outLink(j.url, from), h("span")); }
    put(s.title, j.title); s.title.title = j.title; put(s.of.lastChild, j.title);
    this.root.dataset.status = j.status; this.root.dataset.mode = L.review ? "review" : "work";
    const say = sentenceOf(j, L);
    if (s.now.textContent !== say) {
      put(s.now, say); s.now.dataset.size = say.length <= 30 ? "s" : say.length <= 46 ? "m" : "l";
      rise(s.now); put(document.getElementById("say-now"), say);
    }
    put(s.why, j.status === "failed" ? j.error || "" : ""); s.why.hidden = !s.why.textContent;
    put(s.where, L.where); put(s.round, L.round > 1 && !L.done ? `Round ${L.round}` : ""); this.found(); put(s.cost, j.cost_usd > 0 ? money(j.cost_usd) : ""); put(s.model, (j.model || "").replace(/^deepseek-/, ""));
    const key = j.status + j.pr_url + j.mode;
    if (s.key !== key) {
      s.key = key;
      // The link shows as soon as the pull request is open. It is the main button when a person can use it.
      const read = L.review && j.status === "done", big = (j.status === "done" || j.status === "watching") && !read; s.read.hidden = !read;
      s.pr.replaceChildren(...(j.pr_url ? [outLink(j.pr_url, big ? "Read the pull request" : read ? "See it on GitHub" : `Pull request #${prNo(j)}`, big ? "a.btn" : "a.quiet")] : [])); s.pr.hidden = !j.pr_url;
    }
    s.stop.hidden = L.over;
    for (const b of [s.lines, s.lines2]) { b.hidden = !(j.files > 0); if (j.files > 0) { const [p, m, f] = b.children; put(p, `+${j.added}`); put(m, `−${j.removed}`); put(f, plural(j.files, "file")); b.setAttribute("aria-label", `Show all code changes: ${plural(j.files, "file")}, ${j.added} added, ${j.removed} removed`); } }
    this.cells(); this.clock(true); if (this.ready) this.doing();
  }

  // How many problems the review knows. The titles are not for this level.
  found() { const n = this.lab.review && !this.lab.done ? this.log.findings.size : 0; put(this.s.found, n ? countOf(n) : ""); }

  shape() { return (this.lab = labOf(this.log.track, this.job)); }

  // The names under the pods. They glide to their new places, as the pods do.
  cells() {
    const L = this.lab, s = this.s, big = L.done ? "all" : L.fresh ? "none" : String(L.at), key = L.nodes.map((n) => n.state + n.round + n.sent).join() + big;
    if (s.labKey === key) return;
    const go = s.labKey && this.ready && !calmMotion.matches && s.big !== big && s.cells[0].say.animate, before = go && s.cells.map((c) => c.say.getBoundingClientRect());
    s.labKey = key; s.big = big; this.root.dataset.big = L.done || L.fresh ? "all" : "one";
    L.nodes.forEach((n, i) => {
      const c = s.cells[i], here = i === L.at && !L.done && !L.fresh;
      c.li.dataset.state = L.done && n.state === "past" ? "done" : n.state; c.li.toggleAttribute("data-here", here); c.li.toggleAttribute("data-sent", n.sent || n.found); c.li.toggleAttribute("data-found", n.found);
      here ? c.node.setAttribute("aria-current", "step") : c.node.removeAttribute("aria-current");
      c.node.setAttribute("aria-label", hearOf(n)); put(c.note, [n.round > 1 && `round ${n.round}`, noteOf(n)].filter(Boolean).join(", "));
    });
    if (before) s.cells.forEach((c, i) => {
      const a = before[i], b = c.say.getBoundingClientRect(), dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top - b.top;
      if (b.width && Math.abs(dx) + Math.abs(dy) > 2) c.say.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.3,.7,.2,1)" });
    });
  }

  doing() {
    const shots = this.log.shots; this.s.shots.hidden = !shots;
    if (shots) { const v = this.log.track.visits[shots.visit]; this.s.shots.href = `#${encodeURIComponent(this.id)}/${v && shots.visit >= this.log.track.base && this.stages.includes(v.stage) ? v.stage : "log"}`; }
    const list = this.log.acts(3, this.job.now), key = list.map((a) => a.id + a.kind + a.text).join("|");
    if (this.s.doneKey === key) return; this.s.doneKey = key;
    const old = new Map([...this.s.doing.children].map((n) => [n.dataset.k, n]));
    this.s.doing.replaceChildren(...list.map((a) => { const k = a.id + a.text; if (old.has(k)) return old.get(k); const li = h("li", { title: a.text }, h("i"), h("span", null, a.text)); li.dataset.k = k; li.dataset.kind = a.kind; if (old.size) rise(li); return li; }));
  }

  clock(always) {
    if (!this.id || !this.s || document.hidden) return;
    const j = this.job, now = Date.now(), s = this.s;
    if (!always && isOver(j)) return;
    put(s.time, j.started_at ? long((j.ended_at || now) - j.started_at) : "");
    labOf(this.log.track, j, now).nodes.forEach((n, i) => put(s.cells[i].time, n.ms >= 1000 ? brief(n.ms) : n.round ? "1 s" : ""));
    if (this.part) { this.sums(); for (const sec of this.secs) for (const it of sec.items.slice(-8)) tick(it, now); }
  }

  // ---- events

  take(e) {
    if (!this.id || e.job !== this.id) return;
    if (!this.ready) { this.early.push(e); return; }
    this.log.take(e);
    // At level 1, words and output of the model change nothing on the page.
    if (!this.part && (e.type === "delta" || e.type === "tool_out")) { this.log.dirty.clear(); return; }
    // Words come faster than anyone reads them. 10 times each second is smooth, and costs a sixth.
    if (this.raf) return;
    const rest = this.drawn + 90 - performance.now(), go = () => { this.raf = -1; this.onFrame(() => { this.raf = 0; this.drawn = performance.now(); this.draw(); }); };
    if (rest > 4) this.raf = setTimeout(go, rest); else go();
  }

  draw() {
    if (!this.id || !this.ready) return;
    this.shape(); this.cells(); this.doing(); this.found();
    if (!this.part) { this.log.dirty.clear(); return; }
    for (const it of this.log.dirty) {
      if (!it.node || !it.node.isConnected) continue;
      if (it.remake) { const old = it.node; old.replaceWith(make(it)); } else paint(it);
    }
    this.log.dirty.clear();
    this.report();
    this.fill();
    if (this.follow) { scrollTo(0, document.documentElement.scrollHeight); this.lastY = scrollY; }
    this.hint();
  }

  // ---- level 2

  // `part` is a stage, "log" for everything, or "" for the lab.
  show(part) {
    if (part !== "log" && !this.stages.includes(part)) part = "";
    if (!this.s || part === this.part) return;
    const old = this.part; this.part = part; this.follow = false;
    for (const it of this.log.items) { it.node = it.r = null; }
    this.secs = []; this.seen = 0; this.s.list.replaceChildren(); this.s.empty = null; this.s.review.replaceChildren(); this.s.review.hidden = true; this.finds = null;
    this.root.dataset.level = part ? "2" : "1"; this.s.detail.hidden = !part; this.s.newest.hidden = true;
    for (const c of this.s.cells) c.li.toggleAttribute("data-open", c.stage === part);
    if (!this.id) return;
    scrollTo(0, 0); this.lastY = 0;
    if (part) {
      put(this.s.head, part === "log" ? "The log" : nameOf(part));
      if (this.ready) this.draw(); this.sums();
      rise(this.s.detail, 12); this.s.head.focus({ preventScroll: true });
    } else { this.doing(); const c = this.s.cells.find((x) => x.stage === old); (c ? c.node : this.s.all).focus({ preventScroll: true }); }
  }

  // The review itself, above the steps: the findings as they come in the stage Review, and all of it in the stage Report. Read-only.
  report() {
    const r = this.lab.review && (this.part === "review" || this.part === "report") ? this.log.review : null, box = this.s.review;
    box.hidden = !r; if (!r) return;
    if (!this.finds) { this.finds = new Findings(); box.replaceChildren(h("h3.verdict"), h("p.says"), h("p.untested"), this.finds.box, h("p.untested")); }
    const [title, says, not, , end] = box.children, all = this.part === "report", j = this.job;
    put(title, all ? VERDICTS[r.verdict] || "" : r.findings.length ? countOf(r.findings.length) : ""); title.hidden = !title.textContent; title.dataset.verdict = all ? r.verdict : "";
    put(says, all ? r.text : ""); says.hidden = !says.textContent; put(not, all && r.not_tested ? `Not tested: ${r.not_tested}` : ""); not.hidden = !not.textContent;
    put(end, all && j.status === "done" && j.pr_url && r.findings.length ? "These are all findings. GitHub has only the ones that you kept." : ""); end.hidden = !end.textContent;
    this.finds.set(r.findings);
  }

  // Add the steps that are new. A visit to a stage is one section. The newest visit is open.
  fill() {
    const items = this.log.items, visits = this.log.track.visits, base = this.log.track.base, all = this.part === "log", above = this.lab.review && !all;
    visits.forEach((v, i) => { if ((all || i >= base && v.stage === this.part) && !this.secs.some((x) => x.i === i)) this.section(v, i); });
    if (!visits.length && items.length && all && !this.secs.length) this.section(null, 0);
    const byVisit = new Map(this.secs.map((x) => [x.i, x])), first = this.seen === 0;
    for (; this.seen < items.length; this.seen++) { const it = items[this.seen], sec = byVisit.get(it.visit); if (above && (it.k === "finding" || it.k === "verdict")) continue; if (sec) { sec.items.push(it); if (!first && sec.open) sec.body.append(make(it)); } }
    if (first) { for (const sec of this.secs) if (sec.open) this.build(sec); if (!all && this.secs.length === 1) this.secs[0].node.toggleAttribute("data-bare", true); }
    const none = !this.secs.some((x) => x.items.length), n = !all && this.lab.nodes.find((x) => x.stage === this.part);
    const say = !none ? "" : all ? "Nothing happened yet." : n.state === "skip" ? "This stage was not necessary, so I skipped it." : n.state === "later" ? "This stage did not start yet." : this.secs.length ? "This stage has no steps to show." : "This stage did not start yet.";
    if (!this.s.empty && say) this.s.list.append(this.s.empty = h("p.s-note"));
    if (this.s.empty) { put(this.s.empty, say); this.s.empty.hidden = !say; }
    this.sums();
  }

  section(v, i) {
    const all = this.part === "log", sec = { v, i, items: [], open: true, id: "round-" + i }, prev = this.secs[this.secs.length - 1];
    sec.title = h("b", null, !v ? "Steps" : all ? NAMES[v.stage] + (v.round > 1 ? `, round ${v.round}` : "") : `Round ${v.round}`);
    sec.head = h("button.round", { type: "button", "aria-expanded": "true", "aria-controls": sec.id, onclick: () => { this.fold(sec, !sec.open); play(PRESS, { loud: .7 }); } }, sec.title, sec.sum = h("span.sum"), sec.chip = h("b.chip", { hidden: true }));
    sec.body = h("div.list", { id: sec.id }); sec.end = h("p.s-end", { hidden: true });
    sec.node = h("section.visit", null, h("h3", null, sec.head), sec.body, sec.end);
    this.secs.push(sec); this.s.list.append(sec.node);
    // An older round closes only before the user sees it. Later, nothing moves by itself.
    if (prev && !all && this.seen === 0) this.fold(prev, false);
  }
  fold(sec, open) {
    sec.open = open; sec.head.setAttribute("aria-expanded", String(open)); sec.node.toggleAttribute("data-shut", !open);
    if (open) this.build(sec); else { sec.body.replaceChildren(); for (const it of sec.items) it.node = it.r = null; }
  }
  build(sec, from = Math.max(0, sec.items.length - MANY)) {
    const hide = sec.items.slice(0, from);
    sec.body.replaceChildren(...(hide.length ? [h("button.quiet.more", { type: "button", onclick: () => { const y = document.documentElement.scrollHeight - scrollY; this.build(sec, Math.max(0, from - MANY)); scrollTo(0, document.documentElement.scrollHeight - y); } }, plural(hide.length, "earlier step"))] : []), ...sec.items.slice(from).map(make));
  }

  // Time and result of the stage and of each round.
  sums() {
    const j = this.job, now = Date.now(), n = this.lab.nodes.find((x) => x.stage === this.part);
    const WORD = { now: "Runs now", watch: "Watches the checks", ask: "Needs your answer", again: "Waits in the line", bad: "Failed", cut: "Stopped", skip: "Skipped", later: "Not started", back: n && n.sent ? "Sent the work back" : "Runs again", past: n && n.sent ? "Sent the work back" : n && n.found ? foundText(n.stage) : "Complete" };
    const text = n ? [WORD[n.state], n.round > 1 && plural(n.round, "round"), n.ms > 0 && long(Math.max(1000, n.ms))] : [this.lab.where, j.started_at && long((j.ended_at || now) - j.started_at), plural(j.turns, "turn")];
    this.s.detail.dataset.state = n ? n.state : ""; const key = text.filter(Boolean);
    if (this.s.sumKey !== key.join("|")) { this.s.sumKey = key.join("|"); this.s.sum.replaceChildren(...key.map((t, i) => h(i ? "span" : "b", null, t))); }
    for (const sec of this.secs) {
      if (!sec.v) continue;
      const old = isReview(j) || sec.i < this.log.track.base, back = !old && sec.v.result === "fail" && this.log.track.visits[sec.i + 1], run = !sec.v.result && !sec.v.to && !this.lab.over, word = sec.v.result === "pass" ? "passed" : back ? "went back" : sec.v.result ? old ? foundOf(sec.v.stage) : "failed" : run ? "runs" : "";
      put(sec.sum, [plural(sec.items.length, "step"), brief(Math.max(1000, timeOf(sec.v, j, now)))].join(", "));
      put(sec.chip, word); sec.chip.hidden = !word; sec.chip.className = "chip" + ({ passed: "", "went back": " known", "found a problem": " known", "did not finish": " known", failed: " bad", runs: " run" }[word] ?? "");
      // The last step can say the same.
      const last = sec.items[sec.items.length - 1], note = last && last.k === "note" && last.text.startsWith(sec.v.note) ? "" : sec.v.note; put(sec.end, note ? note + (/[.?!]$/.test(note) ? "" : ".") : ""); sec.end.hidden = !note || !sec.open;
    }
  }

  // ---- the newest step. The page follows it only after the user asks for it.

  hint() {
    const end = document.documentElement.scrollHeight - innerHeight - scrollY, live = this.part && !isOver(this.job) && (this.part === "log" || this.part === this.stages[this.lab.at]);
    this.s.newest.hidden = !live || this.follow || end < 60;
  }
  catchUp() {
    const sec = this.secs[this.secs.length - 1]; if (sec && !sec.open) this.fold(sec, true);
    this.follow = true; this.draw(); play(PRESS);
  }
  scrolled() {
    if (!this.id || !this.part) return;
    const y = scrollY; if (y < this.lastY - 2) this.follow = false; this.lastY = y;
    this.hint();
  }

  // ---- controls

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

  // ---- level 3: all code changes, file by file

  async diff() {
    play(PRESS);
    const id = this.id, body = h("div.files", null, h("p.s-note", null, "I get the change.")), index = h("nav.index", { "aria-label": "Files" }), sum = h("p.facts");
    const d = h("dialog.whole", { "aria-labelledby": "whole-name", onclose: () => { see && see.disconnect(); d.remove(); } },
      h("div.whole-head", null, h("div", null, h("h2", { id: "whole-name" }, "All code changes"), sum), h("button.btn.ghost", { type: "button", onclick: () => d.close() }, "Close")), h("div.whole-body", null, index, body));
    let see = null;
    document.body.append(d); d.showModal();
    const counts = (a, r) => [h("i.plus", null, `+${a}`), " ", h("i.minus", null, `−${r}`)];
    try {
      const res = await fetch(`api/jobs/${encodeURIComponent(id)}/diff`);
      if (!res.ok) throw 0;
      const files = patchFiles(await res.text());
      if (!files.length) { body.replaceChildren(h("p.s-note", null, "No change yet.")); return; }
      sum.replaceChildren(h("span", null, plural(files.length, "file")), h("span", null, ...counts(files.reduce((n, f) => n + f.added, 0), files.reduce((n, f) => n + f.removed, 0))));
      let left = 12000;
      const links = new Map();
      body.replaceChildren(...files.map((f, i) => {
        const { box, more, count } = diffRows(f.patch, left, true), cut = f.path.lastIndexOf("/") + 1, tag = f.gone ? "removed" : f.fresh ? "new" : "";
        left = Math.max(0, left - count);
        const sec = h("section.panel.file", { tabIndex: -1, "aria-label": f.path }, h("div.file-name", null, h("h3", null, h("span", null, f.path.slice(0, cut)), f.path.slice(cut)), tag && h("b.chip" + (f.gone ? ".bad" : ""), null, tag), h("p", null, ...counts(f.added, f.removed))),
          count ? box : h("p.s-more", null, more ? "This file is too long to show here." : "This file has no text to show."), count > 0 && more > 0 && h("p.s-more", null, `${plural(more, "more line")}. The pull request shows them.`));
        const go = h("button.to", { type: "button", title: f.path, onclick: () => { sec.scrollIntoView({ block: "start", behavior: calmMotion.matches ? "auto" : "smooth" }); sec.focus({ preventScroll: true }); } }, h("span.in-file", null, h("b", null, f.path.slice(cut)), h("small", null, f.path.slice(0, cut) || "the main folder")), h("span.end", null, ...counts(f.added, f.removed)));
        links.set(sec, go); index.append(go);
        return sec;
      }));
      // The list shows which file is on the screen.
      const on = new Set(); see = new IntersectionObserver((list) => { for (const e of list) e.isIntersecting ? on.add(e.target) : on.delete(e.target); const top = [...links.keys()].find((x) => on.has(x)); for (const [sec, go] of links) sec === top ? go.setAttribute("aria-current", "true") : go.removeAttribute("aria-current"); }, { root: d, rootMargin: "-110px 0px -45% 0px" });
      for (const sec of links.keys()) see.observe(sec);
    } catch { body.replaceChildren(h("p.s-note", null, "The change does not load. Close this and try again.")); }
  }
}
