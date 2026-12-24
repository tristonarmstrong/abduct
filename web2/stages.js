// The seven stages of a job, and what each of them says now. Only data goes in and out: no page here.
// `Track` keeps the visits: the job is in one stage at a time, and it can come back for a new round.

export const STAGES = ["read", "setup", "work", "check", "review", "ship", "watch"];
export const NAMES = { read: "Read", setup: "Set up", work: "Work", check: "Check", review: "Review", ship: "Ship", watch: "Watch" };
export const nameOf = (stage) => NAMES[stage] || String(stage);
// A job that is done can go back to the line, because a person wrote a comment on its pull request.
export const hasComment = (j) => j.status === "queued" && j.stage === "watch" && /comment/i.test(j.now || "");
// `done` in a few words. Only GitHub knows if a person merged the pull request.
export const doneOf = (j) => ({ merged: "Merged", closed: "Closed, not merged" })[j.pr_state] || "Pull request is ready";
export const isOver = (j) => j.status === "done" || j.status === "failed" || j.status === "stopped";
// These stages can send the work back.
export const BACK = ["check", "review", "watch"];

export class Track {
  constructor() { this.visits = []; }
  get last() { return this.visits[this.visits.length - 1] || null; }
  of(stage) { return this.visits.filter((v) => v.stage === stage); }

  take(e) {
    if (e.type !== "stage") return;
    const last = this.last;
    if (e.status === "start") {
      if (last && last.to == null) last.to = e.at;           // the container was gone, so the stage has no end
      this.visits.push({ stage: e.stage, round: this.of(e.stage).length + 1, from: e.at, to: null, result: "", note: "" });
      return;
    }
    let v = this.of(e.stage).pop();
    if (!v) this.visits.push((v = { stage: e.stage, round: 1, from: e.at, to: null, result: "", note: "" }));
    if (v.to == null) v.to = e.at;
    v.result = e.status; v.note = e.note || "";
  }

  // The stages that sent the work back at least one time.
  get sent() { return BACK.filter((s) => this.visits.some((v, i) => v.stage === s && v.result === "fail" && this.visits[i + 1])); }
}

// The time in a visit. A job that is over does not count more time.
export const timeOf = (v, job, now) => Math.max(0, (v.to ?? (isOver(job) ? job.ended_at || v.from : now)) - v.from);

// What the lab shows. State of a stage:
//   later   did not start               now, watch, ask   the job is here: works, waits for CI, waits for the user
//   past    did its part                again             the job is here, but waits in the line
//   back    was here, runs again        bad, cut          the job ended here: failed, stopped
//   skip    was not necessary
export function labOf(track, job, now = Date.now()) {
  const any = track.visits.length > 0, done = job.status === "done", fresh = job.status === "queued" && !any && !job.started_at && !job.pr_url;
  const at = Math.max(0, STAGES.indexOf(job.stage)), here = { working: "now", watching: "watch", waiting: "ask", failed: "bad", stopped: "cut", queued: "again" }[job.status] || "now";
  const nodes = STAGES.map((stage, i) => {
    const all = track.of(stage), v = all[all.length - 1];
    let state;
    if (fresh) state = "later";
    else if (done || i < at) state = v || !any ? "past" : "skip";
    else if (i === at) state = job.status === "stopped" && !any ? "later" : here;
    else state = v ? "back" : "later";
    return { stage, name: NAMES[stage], state, round: all.length, ms: all.reduce((sum, x) => sum + timeOf(x, job, now), 0), talk: i === at && hasComment(job), sent: !!v && v.result === "fail" && i !== at };
  });
  const where = `stage ${at + 1} of ${STAGES.length}: ${NAMES[STAGES[at]]}`;
  return {
    nodes, at, fresh, done, over: isOver(job), sent: track.sent,
    open: fresh ? 0 : at,         // so many tubes have goo
    round: nodes[at].round,
    where: done ? "Done" : fresh ? "In the line" : { failed: "Failed in ", stopped: "Stopped in " }[job.status]?.concat(where) || where[0].toUpperCase() + where.slice(1),
  };
}

// The way of the goo from one look at the lab to the next. null: it does not move, or no tube goes there.
export function moveOf(a, b) {
  if (!a || a.fresh || b.fresh || a.at === b.at || a.over || b.over && !b.done) return null;
  const from = STAGES[a.at], to = STAGES[b.at];
  if (b.at > a.at) return { from, to, back: false };
  return to === "work" && BACK.includes(from) ? { from, to, back: true } : null;
}

// Short words under a stage.
export function noteOf(n) {
  switch (n.state) {
    case "skip": return "skipped";
    case "ask": return "needs you";
    case "bad": return "failed";
    case "cut": return "stopped";
    case "again": return n.talk ? "new comment" : n.stage === "watch" ? "CI failed" : "waits";
    case "back": return n.sent ? "sent it back" : "runs again";
    case "past": return n.sent ? "sent it back" : "";
    default: return "";
  }
}
// The same for a person who hears the page.
const HEAR = { later: "Did not start yet", now: "Runs now", watch: "Watches the checks now", ask: "Waits for your answer", again: "Waits in the line", past: "Complete", back: "Runs again later", bad: "Failed", cut: "Stopped", skip: "Skipped" };
export const hearOf = (n) => `${n.name}. ${n.sent ? "Sent the work back" : HEAR[n.state]}${n.round > 1 ? `, round ${n.round}` : ""}. Show the details.`;

// The one large sentence.
export function sentenceOf(job, lab) {
  const dot = (t) => t + (/[.?!…]$/.test(t) ? "" : "."), now = dot(job.now || "Works");
  switch (job.status) {
    case "queued": return lab.fresh ? "I start this when the line is free." : hasComment(job) ? "There is a new comment. I read it when the line is free." : job.stage === "watch" ? "CI failed. I repair it when the line is free." : "I continue when the line is free.";
    // After a watch, `now` says how it ended.
    case "done": if (job.pr_state === "merged") return "The pull request is merged.";
      return job.stage === "watch" && job.now ? now : "The pull request is ready.";
    case "failed": return "This did not work.";
    case "stopped": return job.error ? "The agent stopped this job." : "You stopped this job.";
    default: return now;
  }
}

// ---- the story of the goo. It sleeps, wakes, grows antennae stage by stage, and hatches when the pull request is ready.
// It has no face. Its size, its color, its glass and its antennae say how it is. Weights, so one state can change into the next.
//   blue: the light of the UFO. hatch: the glass is open and it stands out. broken: the glass is broken. ice: the goo is frozen.
//   droop: 0 the antennae stand, 1 they hang, less than 0 they stretch up.
const CALM = { blue: 0, hatch: 0, broken: 0, ice: 0, droop: 0 };
const STORY = {
  queued: {}, again: { droop: .6 }, working: {}, watching: { blue: 1 }, waiting: { droop: -.45 },
  done: { hatch: 1 }, failed: { broken: 1, droop: 1 }, stopped: { ice: 1, droop: .7 },
};
export const TRAITS = Object.keys(CALM);
// null: only goo, no creature. That is an empty pod, or a stage that the job left.
export const storyOf = (state) => (STORY[state] ? { ...CALM, ...STORY[state] } : null);
// The antennae start to grow when the work starts.
export const grownOf = (j) => (j.status === "done" ? 1 : Math.max(0, STAGES.indexOf(j.stage) - 1) / STAGES.length);

// ---- the pod on the home page: the height of the goo is the stage. The surface at level l is at .83 - .86 l + .17 l².
const markAt = (i) => .785 - i * (.50 / (STAGES.length - 1));
export function levelOf(j) {
  if (j.status === "done") return .97;
  if (j.status === "queued" && !j.pr_url) return .13;
  const level = Math.max(.13, (.86 - Math.sqrt(.7396 - .68 * (.83 - markAt(Math.max(0, STAGES.indexOf(j.stage)))))) / .34);
  return j.status === "failed" ? Math.min(.46, level) : level;     // the glass is broken, and goo ran out
}
