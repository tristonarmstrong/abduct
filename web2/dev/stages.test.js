// bun test web2/dev
import { describe, expect, test } from "bun:test";
import { doneOf, STAGES, labOf, levelOf, moveOf, noteOf, hearOf, sentenceOf, storyOf, grownOf } from "../stages.js";
import { Log, actOf, shotList, shotUrl } from "../log.js";

const T = 1000000;
// "work+" starts, "work." passes, "work!" fails. One second between two events.
function story(text, job = {}) {
  const log = new Log(); let at = T, seq = 0, stage = "read";
  for (const w of text.split(" ").filter(Boolean)) { stage = w.slice(0, -1); log.take({ seq: ++seq, at: (at += 1000), type: "stage", stage, status: { "+": "start", ".": "pass", "!": "fail" }[w.at(-1)], note: "" }); }
  const j = { status: "working", stage, now: "Runs the tests", started_at: T, ended_at: null, pr_url: null, ...job };
  return { log, job: j, lab: labOf(log.track, j, at + 5000) };
}
const states = (l) => l.nodes.map((n) => n.state).join(" ");
const TO_WORK = "read+ read. setup+ setup. work+", TO_CHECK = TO_WORK + " work. check+";

describe("the lab", () => {
  test("a new job has no goo", () => {
    const { lab, job } = story("", { status: "queued", stage: "read", started_at: null });
    expect(states(lab)).toBe("later later later later later later later");
    expect([lab.fresh, lab.open, lab.where, sentenceOf(job, lab)]).toEqual([true, 0, "In the line", "I start this when the line is free."]);
  });
  test("work runs", () => {
    const { lab, job } = story(TO_WORK);
    expect(states(lab)).toBe("past past now later later later later");
    expect([lab.where, lab.round, lab.open, sentenceOf(job, lab)]).toEqual(["Stage 3 of 7: Work", 1, 2, "Runs the tests."]);
    expect(lab.nodes.map((n) => n.ms)).toEqual([1000, 1000, 5000, 0, 0, 0, 0]);
  });
  test("a failed check sends the work back", () => {
    const { lab } = story(TO_CHECK + " check! work+");
    expect(states(lab)).toBe("past past now back later later later");
    expect([lab.round, lab.sent, noteOf(lab.nodes[3])]).toEqual([2, ["check"], "sent it back"]);
    expect(hearOf(lab.nodes[2])).toBe("Work. Runs now, round 2. Show the details.");
  });
  test("round 2 of the check adds the times", () => {
    const { lab } = story(TO_CHECK + " check! work+ work. check+");
    expect([lab.at, lab.round, lab.nodes[3].ms, lab.nodes[3].sent]).toEqual([3, 2, 6000, false]);
  });
  test("a review that found a problem and is skipped later", () => {
    const { lab } = story(TO_CHECK + " check. review+ review! work+ work. check+ check. ship+");
    expect(states(lab)).toBe("past past past past past now later");
    expect(noteOf(lab.nodes[4])).toBe("sent it back"); expect(lab.sent).toEqual(["review"]);
  });
  test("a job that is done with no watch leaves the last tube empty", () => { const { lab } = story(TO_CHECK + " check. review+ review. ship+ ship.", { status: "done" }); expect([states(lab), lab.open]).toEqual(["past past past past past past skip", 5]); });
  test("a review that is off", () => {
    const { lab } = story(TO_CHECK + " check. ship+ ship. watch+ watch.", { status: "done", now: "The pull request is open and its CI passes" });
    expect(states(lab)).toBe("past past past past skip past past"); expect([lab.where, lab.open]).toEqual(["Done", 6]);
  });
  test("CI failed: the job waits in the line, then works again", () => {
    const text = TO_CHECK + " check. review+ review. ship+ ship. watch+", a = story(text, { status: "queued", pr_url: "x" });
    expect(states(a.lab)).toBe("past past past past past past again"); expect(sentenceOf(a.job, a.lab)).toBe("CI failed. I repair it when the line is free.");
    const b = story(text + " watch! work+"); expect(states(b.lab)).toBe("past past now back back back back");
    expect(b.lab.nodes.map(noteOf).slice(3)).toEqual(["runs again", "runs again", "runs again", "sent it back"]);
    expect(moveOf(a.lab, b.lab)).toEqual({ from: "watch", to: "work", back: true });
  });
  test("a comment: the job was done, waits in the line, then works again", () => {
    const text = TO_CHECK + " check. review+ review. ship+ ship. watch+ watch. watch+", a = story(text, { status: "queued", pr_url: "x", now: "There is a new comment. The job waits for its turn." });
    expect([noteOf(a.lab.nodes[6]), sentenceOf(a.job, a.lab)]).toEqual(["new comment", "There is a new comment. I read it when the line is free."]);
    const b = story(text + " watch! work+"); expect([b.lab.at, b.lab.round, moveOf(a.lab, b.lab)]).toEqual([2, 2, { from: "watch", to: "work", back: true }]);
  });
  test("only GitHub says that a pull request is merged", () => {
    expect(["", undefined, "open", "merged", "closed"].map((pr_state) => doneOf({ status: "done", pr_state }))).toEqual(["Pull request is ready", "Pull request is ready", "Pull request is ready", "Merged", "Closed, not merged"]);
  });
  test("the states of the present stage", () => {
    for (const [status, state] of [["waiting", "ask"], ["watching", "watch"], ["failed", "bad"], ["stopped", "cut"]]) expect(story(TO_CHECK, { status, ended_at: T + 9000 }).lab.nodes[3].state).toBe(state);
  });
  test("the time of a job that is over stands still", () => {
    expect(story(TO_CHECK, { status: "stopped", ended_at: T + 9000 }).lab.nodes[3].ms).toBe(2000);
  });
  test("the job can be in a stage with no start", () => {     // the agent found nothing to change for CI
    expect(states(story(TO_CHECK + " check. ship+ ship. watch+ watch! work+ work. check+ check!", { status: "waiting", stage: "watch" }).lab)).toBe("past past past past skip past ask");
  });
  test("a stage with no end is closed by the next start", () => {
    const { log, lab } = story(TO_WORK + " setup+"); expect(log.track.visits[2].to).toBe(T + 6000); expect(states(lab)).toBe("past now back later later later later");
  });
  test("before the events are here, nothing is skipped", () => { expect(states(story("", { stage: "check" }).lab)).toBe("past past past now later later later"); });
});

describe("the goo", () => {
  const at = (stage, status = "working") => story(TO_WORK, { stage, status }).lab;
  test("goes forward, also past a skipped stage", () => { expect(moveOf(at("check"), at("ship"))).toEqual({ from: "check", to: "ship", back: false }); });
  test("goes back only where a tube is", () => { expect(moveOf(at("review"), at("work")).back).toBe(true); expect(moveOf(at("work"), at("setup"))).toBe(null); });
  test("does not move without a change, or when the job failed", () => { expect(moveOf(at("work"), at("work"))).toBe(null); expect(moveOf(null, at("work"))).toBe(null); expect(moveOf(at("work"), at("check", "failed"))).toBe(null); });
  test("rises on the home page with each stage", () => { const l = STAGES.map((stage) => levelOf({ status: "working", stage })); expect(l).toEqual([...l].sort((a, b) => a - b)); });
});

describe("the last actions", () => {
  test("plain words, no commands, no thoughts, no output", () => {
    const log = new Log(); let seq = 0; const ev = (type, f) => log.take({ seq: ++seq, at: T + seq, type, ...f });
    ev("stage", { stage: "work", status: "start" });
    ev("tool", { call: "1", name: "bash", title: "Runs the new test", arg: "SECRET" }); ev("tool_end", { call: "1", ok: false, ms: 1, tail: "SECRET" });
    ev("say", { text: "SECRET" }); log.take({ type: "delta", channel: "think", text: "SECRET" });
    ev("tool", { call: "2", name: "edit", title: "Fixes the loop", arg: "a.js" }); ev("edit", { call: "2", path: "a.js", added: 1, removed: 0, patch: "" }); ev("tool_end", { call: "2", ok: true, ms: 1 });
    ev("tool", { call: "3", name: "bash", title: "", arg: "SECRET" }); ev("tool_end", { call: "3", ok: true, ms: 1 });
    ev("check", { where: "box", name: "test", status: "run" }); ev("check", { where: "box", name: "test", status: "fail", ms: 2, tail: "SECRET" });
    ev("tool", { call: "4", name: "bash", title: "Still runs", arg: "SECRET" });
    expect(log.acts(9).map((a) => a.text)).toEqual(["Runs the new test: failed", "Fixes the loop", "Runs a command", "test failed"]);
    expect(log.acts(3).length).toBe(3); expect(JSON.stringify(log.acts(9))).not.toContain("SECRET");
  });
  test("an event that comes twice counts one time", () => { const log = new Log(); for (let i = 0; i < 2; i++) log.take({ seq: 5, at: T, type: "note", text: "a" }); expect(log.items.length).toBe(1); });
  test("steps know their visit", () => {
    const { log } = story(TO_WORK); log.take({ seq: 99, at: T, type: "note", text: "Found it: \n- one" }); expect(log.items[0].visit).toBe(2); expect(actOf(log.items[0]).text).toBe("Found it");
  });
});

describe("the screenshots", () => {
  const views = [{ caption: "A", before: "1-1-before.png", after: "1-1-after.png" }, { caption: "B", before: "", after: "1-2-after.png", fresh: true }, { caption: "C", before: "1-3-before.png", after: "1-3-after.png", same: true }];
  test("only names of Abduct become a link", () => {
    expect(shotUrl("j1", "1-2-after.png")).toBe("api/jobs/j1/shots/1-2-after.png");
    for (const f of ["", null, "../x.png", "1-2-after.svg", "https://x/1-2-after.png"]) expect(shotUrl("j1", f)).toBe("");
  });
  test("a view that looks the same has one picture", () => { expect(shotList({ job: "j1", views }).map((p) => p.caption + " " + p.when)).toEqual(["A Before", "A After", "B After", "C Before and after"]); });
  test("the log knows the newest ones", () => {
    const { log } = story(TO_WORK); expect(log.shots).toBe(undefined);
    log.take({ seq: 90, at: T, job: "j1", type: "shots", views: [] }); log.take({ seq: 91, at: T, job: "j1", type: "shots", views });
    expect([log.shots.views.length, log.acts(1)[0].text]).toEqual([3, "Took the screenshots"]);
  });
});

describe("the story of the goo", () => {
  test("each end of a job looks different", () => expect(new Set(["done", "failed", "stopped", "working"].map((s) => JSON.stringify(storyOf(s)))).size).toBe(4));
  test("the antennae hang when a job did not end well, and stretch up for a question", () => { for (const s of ["failed", "stopped"]) expect(storyOf(s).droop).toBeGreaterThan(.5); expect(storyOf("waiting").droop).toBeLessThan(0); });
  test("a stage that the job left is only goo", () => { for (const s of ["past", "later", "other"]) expect(storyOf(s)).toBe(null); });
  test("the antennae grow from stage to stage and are complete at the end", () => {
    const g = STAGES.map((stage) => grownOf({ status: "working", stage }));
    expect(g[0]).toBe(0); expect(g[1]).toBe(0); for (let i = 2; i < g.length; i++) expect(g[i]).toBeGreaterThan(g[i - 1]);
    expect(grownOf({ status: "done", stage: "ship" })).toBe(1); expect(g[6]).toBeLessThan(1);
  });
});
