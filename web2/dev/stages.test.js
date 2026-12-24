// bun test web2/dev
import { describe, expect, test } from "bun:test";
import { STAGES, groupsOf, hearOf, labOf, levelOf, moveOf, noteOf, placeOf, reviewWords, sentenceOf, stagesOf } from "../stages.js";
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

describe("a code review", () => {
  const TO_REPORT = "read+ read. setup+ setup. check+ check! review+ review. report+", mode = "review";
  const f = (id, severity, more) => ({ id, severity, title: id, ...more });
  test("has five stages, and nothing goes back", () => {
    const { lab, job } = story("read+ read. setup+ setup. check+ check! review+", { mode });
    expect(lab.nodes.map((n) => n.name).join()).toBe("Read,Set up,Check,Review,Report"); expect(states(lab)).toBe("past past past now later");
    expect([lab.where, lab.sent, noteOf(lab.nodes[2]), sentenceOf(job, lab)]).toEqual(["Stage 4 of 5: Review", [], "found a problem", "Runs the tests."]);
  });
  test("a review with no end says so", () => { expect(noteOf(story("read+ read. setup+ setup. check+ check. review+ review! report+", { mode }).lab.nodes[3])).toBe("did not finish"); });
  test("the end says the verdict, then where the review is", () => {
    const { lab, job } = story(TO_REPORT + " report.", { mode, status: "done", verdict: "blocked", now: "The review is on GitHub" });
    expect([sentenceOf(job, lab), lab.where, states(lab), lab.open]).toEqual(["Not ready to merge.", "The review is on GitHub", "past past past past past", 4]);
  });
  test("an old job with no mode is work", () => { expect(stagesOf({}).length).toBe(7); });
  test("Fix these: seven stages, and only the new visits count", () => {
    const wait = story(TO_REPORT + " report.", { mode: "work", status: "queued", stage: "read" });
    expect([states(wait.lab), wait.lab.nodes[0].ms]).toEqual(["again later later later later later later", 0]);
    const { lab, log } = story(TO_REPORT + " report. read+ read. setup+", { mode: "work" });
    expect(states(lab)).toBe("past now later later later later later"); expect([lab.nodes[0].round, lab.round, lab.sent, log.track.visits.length, log.track.base]).toEqual([1, 1, [], 7, 5]);
    expect(moveOf(story(TO_REPORT, { mode }).lab, lab)).toBe(null);
  });
  test("words on the home page", () => {
    const say = (status, verdict = "") => reviewWords({ mode, status, verdict });
    expect([say("queued"), say("working"), say("waiting"), say("waiting", "ready"), say("done", "conditions"), say("done", "open"), say("failed", "ready"), reviewWords({ status: "done", verdict: "ready" })])
      .toEqual(["", "Reviews it", "", "Ready to merge", "Ready with conditions", "The review did not finish", "", ""]);
  });
  test("the goo rises with each stage", () => { const l = stagesOf({ mode }).map((stage) => levelOf({ mode, status: "working", stage })); expect(l).toEqual([...l].sort((a, b) => a - b)); expect(new Set(l).size).toBe(5); });
  test("groups in order, without the empty ones", () => { expect(groupsOf([f("a", "nice"), f("b", "hard"), f("c", "odd")]).map((g) => g.name + ":" + g.list.map((x) => x.id))).toEqual(["Hard blockers:b", "Nice-to-have:a,c"]); expect(groupsOf([])).toEqual([]); });
  test("the place of a finding", () => { expect([placeOf({ path: "a.ts", line: 4 }), placeOf({ path: "a.ts", line: 0 }), placeOf({ path: "", line: 4 })]).toEqual(["a.ts:4", "a.ts", ""]); });
  test("the same id replaces the finding, and its title stays off the lab", () => {
    const { log } = story(TO_REPORT, { mode }); let seq = 50; const ev = (type, x) => log.take({ seq: ++seq, at: T, type, ...x });
    ev("finding", { value: f("f1", "hard", { proof: "none" }) }); ev("finding", { value: f("f2", "soft") }); ev("finding", { value: f("f1", "soft", { proof: "old" }) });
    expect(log.items.map((it) => it.f.id + it.f.severity)).toEqual(["f1soft", "f2soft"]); expect(log.acts(9)).toEqual([]); expect(log.review.findings.length).toBe(2);
    ev("verdict", { verdict: "conditions", text: "Repair it.", not_tested: "" }); expect([log.review.verdict, log.review.text]).toEqual(["conditions", "Repair it."]);
    ev("card", { value: { id: "c1", kind: "review", title: "Ready with conditions", options: [{ id: "post", label: "Post the review" }], review: { verdict: "conditions", not_tested: "Phones", findings: [f("f2", "soft")] } } });
    expect([log.review.findings.map((x) => x.id), log.review.not_tested]).toEqual([["f2"], "Phones"]); ev("answered", { card: "c1", choice: "post", text: "" }); expect(log.acts(1)[0].text).toBe("You answered: Post the review");
  });
});
