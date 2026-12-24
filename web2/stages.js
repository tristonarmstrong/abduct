// The stages of a job, and what each of them says now: seven for work, five for a code review. Only data goes in and out: no page here.
// `Track` keeps the visits: the job is in one stage at a time, and it can come back for a new round.

export const STAGES = ["read", "setup", "work", "check", "review", "ship", "watch"];
const REVIEW = ["read", "setup", "check", "review", "report"];
export const NAMES = { read: "Read", setup: "Set up", work: "Work", check: "Check", review: "Review", ship: "Ship", watch: "Watch", report: "Report" };
// An old job has no mode. It is work.
export const isReview = (j) => j.mode === "review";
export const stagesOf = (j) => (isReview(j) ? REVIEW : STAGES);
export const nameOf = (stage) => NAMES[stage] || String(stage);
export const isOver = (j) => j.status === "done" || j.status === "failed" || j.status === "stopped";
// These stages can send the work back.
export const BACK = ["check", "review", "watch"];

export class Track {
  // `base`: the first visit of the work, when the job was a review before ("Fix these"). The visits before it belong to the review.
  constructor() { this.visits = []; this.base = 0; }
  get last() { return this.visits[this.visits.length - 1] || null; }
  get now() { return this.base ? this.visits.slice(this.base) : this.visits; }
  of(stage) { return this.now.filter((v) => v.stage === stage); }

  take(e) {
    if (e.type !== "stage") return;
    const last = this.last;
    if (e.status === "start") {
      if (last && last.to == null) last.to = e.at;           // the container was gone, so the stage has no end
      if (e.stage === "read" && this.now.some((v) => v.stage === "report")) this.base = this.visits.length;
      this.visits.push({ stage: e.stage, round: this.of(e.stage).length + 1, from: e.at, to: null, result: "", note: "" });
      return;
    }
    let v = this.of(e.stage).pop();
    if (!v) this.visits.push((v = { stage: e.stage, round: 1, from: e.at, to: null, result: "", note: "" }));
    if (v.to == null) v.to = e.at;
    v.result = e.status; v.note = e.note || "";
  }

  // The stages that sent the work back at least one time.
  get sent() { return BACK.filter((s) => this.now.some((v, i, all) => v.stage === s && v.result === "fail" && all[i + 1])); }
}

// The time in a visit. A job that is over does not count more time.
export const timeOf = (v, job, now) => Math.max(0, (v.to ?? (isOver(job) ? job.ended_at || v.from : now)) - v.from);

// What the lab shows. State of a stage:
//   later   did not start               now, watch, ask   the job is here: works, waits for CI, waits for the user
//   past    did its part                again             the job is here, but waits in the line
//   back    was here, runs again        bad, cut          the job ended here: failed, stopped
//   skip    was not necessary
export function labOf(track, job, now = Date.now()) {
  const review = isReview(job), stages = stagesOf(job);
  // The user selected "Fix these", and the work did not start yet: the visits of the review do not count.
  const old = !review && track.now.some((v) => v.stage === "report"), any = !old && track.now.length > 0, done = job.status === "done", fresh = job.status === "queued" && !any && !job.started_at && !job.pr_url;
  const at = Math.max(0, stages.indexOf(job.stage)), here = { working: "now", watching: "watch", waiting: "ask", failed: "bad", stopped: "cut", queued: "again" }[job.status] || "now";
  const nodes = stages.map((stage, i) => {
    const all = old ? [] : track.of(stage), v = all[all.length - 1];
    let state;
    if (fresh) state = "later";
    else if (done || i < at) state = v || !any ? "past" : "skip";
    else if (i === at) state = job.status === "stopped" && !any ? "later" : here;
    else state = v ? "back" : "later";
    return { stage, name: NAMES[stage], state, round: all.length, ms: all.reduce((sum, x) => sum + timeOf(x, job, now), 0), sent: !review && !!v && v.result === "fail" && i !== at, found: review && !!v && v.result === "fail" && i !== at };
  });
  const where = `stage ${at + 1} of ${stages.length}: ${NAMES[stages[at]]}`;
  return {
    stages, review, nodes, at, fresh, done, over: isOver(job), sent: review || old ? [] : track.sent,
    open: fresh ? 0 : at,         // so many tubes have goo
    round: nodes[at].round,
    where: done ? (review && job.now) || "Done" : fresh ? "In the line" : { failed: "Failed in ", stopped: "Stopped in " }[job.status]?.concat(where) || where[0].toUpperCase() + where.slice(1),
  };
}

// The way of the goo from one look at the lab to the next. null: it does not move, or no tube goes there.
export function moveOf(a, b) {
  if (!a || a.review !== b.review || a.fresh || b.fresh || a.at === b.at || a.over || b.over && !b.done) return null;
  const from = a.stages[a.at], to = b.stages[b.at];
  if (b.at > a.at) return { from, to, back: false };
  return to === "work" && BACK.includes(from) ? { from, to, back: true } : null;
}

// What a stage of a review says when it did not pass. The review itself fails only when it does not come to its end.
export const foundOf = (stage) => (stage === "review" ? "did not finish" : "found a problem");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
export const foundText = (stage) => cap(foundOf(stage));
// Short words under a stage.
export function noteOf(n) {
  switch (n.state) {
    case "skip": return "skipped";
    case "ask": return "needs you";
    case "bad": return "failed";
    case "cut": return "stopped";
    case "again": return n.stage === "watch" ? "CI failed" : "waits";
    case "back": return n.sent ? "sent it back" : "runs again";
    case "past": return n.sent ? "sent it back" : n.found ? foundOf(n.stage) : "";
    default: return "";
  }
}
// The same for a person who hears the page.
const HEAR = { later: "Did not start yet", now: "Runs now", watch: "Watches the checks now", ask: "Waits for your answer", again: "Waits in the line", past: "Complete", back: "Runs again later", bad: "Failed", cut: "Stopped", skip: "Skipped" };
export const hearOf = (n) => `${n.name}. ${n.sent ? "Sent the work back" : n.found ? foundText(n.stage) : HEAR[n.state]}${n.round > 1 ? `, round ${n.round}` : ""}. Show the details.`;

// The one large sentence.
export function sentenceOf(job, lab) {
  const dot = (t) => t + (/[.?!…]$/.test(t) ? "" : "."), now = dot(job.now || "Works");
  switch (job.status) {
    case "queued": return lab.fresh ? "I start this when the line is free." : job.stage === "watch" ? "CI failed. I repair it when the line is free." : "I continue when the line is free.";
    // After a watch, `now` says how it ended.
    case "done": if (lab.review) return dot(VERDICTS[job.verdict] || now);
      return job.stage === "watch" && job.now ? now : "The pull request is ready.";
    case "failed": return "This did not work.";
    case "stopped": return "You stopped this job.";
    default: return now;
  }
}

// ---- the pod on the home page: the height of the goo is the stage. The surface at level l is at .83 - .86 l + .17 l².
const markAt = (i, n) => .785 - i * (.61 / (n - 1));
export function levelOf(j) {
  if (j.status === "done") return .97;
  if (j.status === "queued" && !j.pr_url) return .07;
  const all = stagesOf(j);
  return Math.max(.08, (.86 - Math.sqrt(.7396 - .68 * (.83 - markAt(Math.max(0, all.indexOf(j.stage)), all.length)))) / .34);
}

// ---- a code review

export const VERDICTS = { ready: "Ready to merge", conditions: "Ready with conditions", blocked: "Not ready to merge", open: "The review did not finish" };
export const PROOFS = { shown: "Shown with a command", old: "The old code has it too", none: "Not shown with a command" };
const GROUPS = [["hard", "Hard blockers"], ["soft", "Soft blockers"], ["nice", "Nice-to-have"]];
// The findings in their groups. An empty group is not there. A severity that nobody knows is the smallest one.
export function groupsOf(findings) {
  const of = (f) => (f.severity === "hard" || f.severity === "soft" ? f.severity : "nice");
  return GROUPS.map(([id, name]) => ({ id, name, list: findings.filter((f) => of(f) === id) })).filter((g) => g.list.length);
}
export const placeOf = (f) => (f.path ? f.path + (f.line > 0 ? ":" + f.line : "") : "");

// The few words of a review below its pod on the home page. "" for a job that is work.
export const reviewWords = (j) => !isReview(j) ? "" : (j.status === "done" || j.status === "waiting") && VERDICTS[j.verdict] || (j.status === "working" ? "Reviews it" : j.status === "done" ? "The review is ready" : "");
