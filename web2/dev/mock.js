// Mock abduct. Serves web2/ and plays the contract in docs/design.md with scripted jobs.
//   bun web2/dev/mock.js [port]        default 4778
//   http://127.0.0.1:4778/?scene=live one scene, see `scenes` below
//   http://127.0.0.1:4778/dev/sounds.html the sound board
//   SPEED=4 bun web2/dev/mock.js       four times faster
//   NO_WASM=1                          answers 404 for klectr.wasm
import { join, normalize } from "node:path";

const port = Number(process.argv[2] || process.env.PORT || 4778);
const speed = Number(process.env.SPEED || 1);
const web = join(import.meta.dir, "..");
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";

let seq = Date.now(), jobNo = 11, cardNo = 0, callNo = 0, run = 0;
let jobs = [], inbox = [], logs = {}, patches = {}, ready = {};
const clients = new Set();
const waits = new Map(); // card id -> resolve

const sleep = (ms) => new Promise((r) => setTimeout(r, ms / speed));
const enc = new TextEncoder();
const frame = (e) => enc.encode(`event: e\ndata: ${JSON.stringify(e)}\n\n`);
const savedTypes = new Set(["stage", "say", "tool", "tool_end", "edit", "check", "note", "shots", "card", "answered", "finding", "verdict"]);

function emit(job, type, fields = {}, at = Date.now()) {
  const e = { seq: (seq += 1 + (Math.random() < .1 ? 7 : 0)), job: job ? job.id : null, at, type, ...fields };
  if (job && savedTypes.has(type)) logs[job.id].push(e);
  for (const c of clients) { try { c.enqueue(frame(e)); } catch { clients.delete(c); } }
  return e;
}
const tellReady = () => emit(null, "ready", { value: { ...ready } });
const push = (j, change = {}) => { Object.assign(j, change); emit(j, "job", { value: { ...j } }); };

// ---- sample work

const sampleJobs = [
  ["issue", "acme/orders", 42, "CSV export drops the last row when the file has no trailing newline"],
  ["issue", "acme/orders", 57, "Totals show NaN for an empty cart"],
  ["pr", "acme/website", 318, "Add keyboard navigation to the menu"],
  ["issue", "tinker/kiln", 9, "Crash on start when the config file is empty"],
];
const PATCH = `diff --git a/src/export/csv.ts b/src/export/csv.ts
index 3b1c9ee..a41f0d2 100644
--- a/src/export/csv.ts
+++ b/src/export/csv.ts
@@ -18,14 +18,19 @@ export function parseRows(text: string): Row[] {
   const rows: Row[] = [];
   let start = 0;
   for (let i = 0; i < text.length; i++) {
     if (text[i] !== "\\n") continue;
-    rows.push(parseRow(text.slice(start, i)));
+    rows.push(parseRow(trimReturn(text.slice(start, i))));
     start = i + 1;
   }
-  return rows;
+  // The last row has no newline after it.
+  if (start < text.length) {
+    rows.push(parseRow(trimReturn(text.slice(start))));
+  }
+  return rows;
 }
 
-function parseRow(line: string): Row {
+const trimReturn = (line: string) => line.endsWith("\\r") ? line.slice(0, -1) : line;
+
+function parseRow(line: string): Row {
   return line.split(",").map(unquote);
 }
`;
const PATCH2 = `diff --git a/test/csv.last-row.test.ts b/test/csv.last-row.test.ts
new file mode 100644
index 0000000..77c1b0e
--- /dev/null
+++ b/test/csv.last-row.test.ts
@@ -0,0 +1,16 @@
+import { expect, test } from "bun:test";
+import { parseRows } from "../src/export/csv";
+
+test("keeps the last row with no newline at the end", () => {
+  expect(parseRows("a,b\\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
+});
+
+test("adds no empty row when the file ends with a newline", () => {
+  expect(parseRows("a,b\\n1,2\\n")).toEqual([["a", "b"], ["1", "2"]]);
+});
+
+test("reads windows line ends", () => {
+  expect(parseRows("a,b\\r\\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
+});
+
+// The bug was in parseRows. The writer was correct.
`;
// Screenshots. The pictures are drawings: /api/jobs/<id>/shots/<file> gives an SVG here, and a PNG in the real program.
const SHOTS = [
  { caption: "Order list with the new export button", before: "1-1-before.png", after: "1-1-after.png", fresh: false, same: false },
  { caption: "Export dialog on a phone", before: "", after: "1-2-after.png", fresh: true, same: false },
  { caption: "Login <b>page</b>", before: "", after: "1-3-after.png", fresh: false, same: false },
  { caption: "Settings", before: "1-4-before.png", after: "1-4-after.png", fresh: false, same: true },
];
const drawing = (file) => {
  const [, n, when] = file.split("-"), phone = n === "2", w = phone ? 390 : 1280, after = when.startsWith("after");
  const rows = [0, 1, 2, 3].map((i) => `<rect x="40" y="${190 + i * 70}" width="${w - 80}" height="54" rx="6" fill="#fff"/><rect x="60" y="${211 + i * 70}" width="${phone ? 120 : 300 + i * 40}" height="12" rx="6" fill="#c9c4b8"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="800" viewBox="0 0 ${w} 800"><rect width="${w}" height="800" fill="#f3f0e9"/><text x="40" y="110" font-family="sans-serif" font-size="40" font-weight="700" fill="#26241f">${["Orders", "Export", "Login", "Settings"][n - 1]}</text>${after && n !== "4" ? `<rect x="${w - 190}" y="70" width="150" height="52" rx="8" fill="#0a7d4f"/><text x="${w - 148}" y="104" font-family="sans-serif" font-size="22" fill="#fff">Export</text>` : ""}${rows}</svg>`;
};
// ---- a code review: what the reviewer finds. `raw` is the first form, before Abduct ran the command.
const FINDINGS = [
  { id: "f1", severity: "hard", place: "this", title: "Escape closes the menu and also deletes the search text", text: "The key handler of the menu does not stop the event. The search field gets the same Escape and clears itself, so a user who only closes the menu loses the text.",
    fix: "Call event.stopPropagation() in onMenuKey after the menu closes.", path: "src/menu/keyboard.ts", line: 45, proof: "shown", command: "npx playwright test menu-escape", output: "\u001b[31m✗\u001b[0m menu-escape.spec.ts:12 keeps the search text\n\n  Expected: \"boots\"\n  Received: \"\"\n\n  1 failed\n  3 passed (4.1s)" },
  { id: "f2", severity: "soft", place: "this", title: "Focus stays on a hidden item after the sub menu closes", text: "closeSub() hides the list, but the focus stays inside. The next Tab goes to the start of the page.", fix: "Move the focus to the button of the sub menu in closeSub().", path: "src/menu/SubMenu.tsx", line: 88, proof: "shown", command: "npx playwright test submenu-focus", output: "✗ submenu-focus.spec.ts:8 returns the focus\n  Expected: button \"Products\"\n  Received: body" },
  { id: "f3", severity: "soft", place: "later", title: "The language switch has no name for a screen reader", text: "The button has only a flag, so a screen reader says \"button\".", fix: "Add aria-label with the name of the language.", path: "src/header/LanguageSwitch.tsx", line: 14, proof: "old", command: "npx axe http://localhost:5173 --rules button-name", output: "1 violation: button-name\n  <button class=\"lang\">" },
  { id: "f4", severity: "nice", place: "this", title: "Two key handlers do the same work", text: "onMenuKey and onSubKey have the same six cases. <b>A change in one of them</b> is easy to forget in the other.", fix: "Use one handler with the list as its argument.", path: "src/menu/keyboard.ts", line: 71, proof: "none", command: "", output: "" },
];
const MANY = [...FINDINGS, ...["The arrow keys skip an item that is disabled", "Home and End do nothing in a sub menu", "The menu listens for keys while it is closed", "A right-to-left page moves the wrong way", "The focus ring has a contrast of 2.1 to 1 in the dark theme", "The new test waits for a fixed time of 500 ms", "The type MenuItem allows an item with no label", "The changelog does not name the new keys"].map((title, i) => ({
  id: "f" + (i + 5), severity: ["hard", "soft", "soft", "soft", "nice", "nice", "nice", "nice"][i], place: i === 3 ? "later" : "this", title, text: "The user sees this with the menu open and a long list of items.", fix: "See the pattern in the main menu.", path: i === 7 ? "CHANGELOG.md" : "src/a/very/long/path/to/the/parts/of/the/navigation/menu-item-" + i + ".tsx", line: i === 7 ? 0 : 20 + i, proof: ["shown", "none", "shown", "old", "none", "none", "none", "none"][i], command: i % 2 ? "" : "npm test -- menu", output: i % 2 ? "" : "1 failed" }))];
const SAYS = { ready: ["Ready to merge", "I found no problems. The keyboard works in the menu, in the sub menus and in the search field."], conditions: ["Ready with conditions", "The change does what it says. Repair the soft blockers first."],
  blocked: ["Not ready to merge", "The keyboard works in the menu, but the Escape key deletes the text of the search field."], open: ["The review did not finish", "The review used its 20 minutes. These are the findings until then."] };
const verdictOf = (list) => list.some((f) => f.severity === "hard") ? "blocked" : list.some((f) => f.severity === "soft" && f.place === "this") ? "conditions" : "ready";
const COMMIT = "9f1c2ab44d0e5b7c8a90e1f2d3c4b5a697887766";

const cardKinds = {
  question: { title: "Which date format should the export use?", body: "The issue asks for \"a normal date\". The code has two formats now.",
    evidence: "src/export/csv.ts:41    format(row.date, \"yyyy-MM-dd\")\nsrc/export/pdf.ts:88    format(row.date, \"dd/MM/yyyy\")",
    options: [["ISO 8601, like 2026-12-22", true], ["day first, like 22/12/2026"], ["keep both"]] },
  key: { title: "Abduct needs a DeepSeek key.", body: "The key stays on this computer, in ~/.config/abduct/key.", evidence: "",
    options: [], input: { label: "DeepSeek key", placeholder: "sk-…", secret: true } },
  diff: { title: "This change edits an existing test. Is that right?", body: "The old test expects the wrong result. The agent changed one line.",
    evidence: "--- a/test/csv.test.ts\n+++ b/test/csv.test.ts\n@@ -12,3 +12,3 @@\n test(\"counts rows\", () => {\n-  expect(parseRows(sample).length).toBe(2);\n+  expect(parseRows(sample).length).toBe(3);\n });",
    options: [["yes, keep the change", true], ["no, restore the test"], ["stop the job"]] },
  access: { title: "You cannot push to acme/orders. Use a fork?", body: "gh is signed in as sam. That account can read this repository only.", evidence: "gh: HTTP 403: Resource not accessible",
    options: [["make a fork", true], ["stop the job"]] },
  budget: { title: "This job used 1.00 USD. Continue?", body: "The fix works. One lint error is left.", evidence: "",
    options: [["continue, 1.00 USD more", true], ["open the PR as it is"], ["stop the job"]] },
  trouble: { title: "The tests failed 3 times. What next?", body: "The same test fails each time. It needs a database that is not in the box.",
    evidence: "FAIL test/db.test.ts\n  connect ECONNREFUSED 127.0.0.1:5432\n    at TCPConnectWrap.afterConnect (node:net:1555:16)\n\n 1 failed, 212 passed",
    options: [["open the PR, name the failed test", true], ["try again with the larger model"], ["stop the job"]] },
};
function makeCard(job, kind) {
  const k = cardKinds[kind];
  return { id: "c" + ++cardNo, job: job ? job.id : null, kind, title: k.title, body: k.body, evidence: k.evidence,
    options: k.options.map(([label, rec], i) => ({ id: "abcd"[i], label, recommended: !!rec })), input: k.input || null, created_at: Date.now() };
}
function openCard(job, kind) {
  const card = makeCard(job, kind);
  inbox.push(card);
  if (job) push(job, { status: "waiting", now: "Waits for your answer" });
  emit(job, "card", { value: card });
  return card;
}
const ask = (job, kind) => { const c = openCard(job, kind); return new Promise((r) => waits.set(c.id, r)); };

function addJob(i, over = {}) {
  const [kind, repo, number, title] = sampleJobs[i % sampleJobs.length];
  return newJob(kind, repo, number, title, over);
}
function newJob(kind, repo, number, title, over = {}) {
  const j = { id: "j" + ++jobNo, kind, repo, number, title, mode: "work", verdict: "", url: `https://github.com/${repo}/${kind === "pr" ? "pull" : "issues"}/${number}`,
    status: "queued", stage: "read", now: "Waits in the queue", turns: 0, cost_usd: 0, model: "deepseek-flash",
    files: 0, added: 0, removed: 0, created_at: Date.now(), started_at: null, ended_at: null, pr_url: null, error: null, ...over };
  jobs.push(j); logs[j.id] = []; patches[j.id] = "";
  return j;
}

// ---- one job, step by step. `quick` writes the log with no delay, for finished scenes.

// `back`: the stages that send the work back, in order: "check", "review". `review: false`: the review is off.
// `ci`: "" goes from ship to done, "pass", "fail" (it fails one time, he repairs it), "hold" (it runs until the scene ends).
async function play(j, { ends = "done", card = "question", until = null, quick = false, ci = "", from = null, back = [], review = true, shots = false, found = FINDINGS, limit = false, choice = "" } = {}) {
  const mine = run;
  let clock = Date.now() - (quick ? 340000 : 0);
  const live = () => mine === run && ["working", "watching", "waiting", "queued"].includes(j.status);
  const wait = async (ms) => { clock += ms; if (!quick) { await sleep(ms); if (!live()) throw "gone"; } };
  const ev = (type, f) => (quick && !savedTypes.has(type)) ? null : emit(j, type, f, quick ? clock : Date.now());
  const now = (s, more = {}) => push(j, { status: "working", now: s, ...more });
  const stop = (name) => { if (until === name) throw "until"; };
  const type = async (channel, text) => {
    for (const w of text.match(/\S+\s*/g)) { ev("delta", { channel, text: w }); await wait(18 + Math.random() * 45); }
    if (channel === "say") ev("say", { text });
  };
  const turn = () => push(j, { turns: j.turns + 1, cost_usd: +(j.cost_usd + 0.004 + Math.random() * 0.005).toFixed(4) });
  const tool = async (name, title, arg, out = "", { ok = true, ms = 900, says = title } = {}) => {
    const call = "t" + ++callNo;
    turn(); now(says); ev("tool", { call, name, title, arg });
    const lines = out.split("\n");
    for (const l of lines) { if (out) ev("tool_out", { call, text: l + "\n" }); await wait(ms / lines.length); }
    ev("tool_end", { call, ok, ms, tail: out.slice(-2000) });
    await wait(220);
    return call;
  };
  const check = async (name, command, status, ms, tail) => {
    ev("check", { where: "box", name, command, status: "run", ms: 0, tail: "" });
    await wait(ms);
    ev("check", { where: "box", name, command, status, ms, tail });
    await wait(260);
  };
  const remote = (name, status, ms = 0, tail = "") => ev("check", { where: "ci", name, command: "", status, ms, tail });
  const CI = ["ci / test (ubuntu)", "ci / test (windows)", "ci / lint", "deploy preview"];
  const now_ = (n) => push(j, { now: `CI runs: ${n} of 4 checks are complete` });
  const watch = async (bad) => {
    push(j, { status: "watching", stage: "watch", now: "Waits for the CI checks", pr_url: `https://github.com/${j.repo}/pull/${j.number + 71}` });
    ev("stage", { stage: "watch", status: "start", note: "" });
    await wait(1200); for (const n of CI) remote(n, "run");
    stop("watch");
    now_(0); await wait(2600); remote(CI[2], "known", 21000, "src/legacy/menu.js\n  12:3  error  'x' is never used  no-unused-vars");
    await wait(1500); now_(1); remote(CI[3], "pass", 34000); now_(2);
    await wait(1800); remote(CI[0], "pass", 58000); now_(3);
    await wait(1600); if (!bad) { remote(CI[1], "pass", 81000); return ev("stage", { stage: "watch", status: "pass", note: "3 pass, 1 known" }); }
    remote(CI[1], "fail", 83000, "✗ test/csv.last-row.test.ts > reads windows line ends [1.02ms]\n  Expected: [[\"a\", \"b\"], [\"1\", \"2\"]]\n  Received: [[\"a\", \"b\\r\"], [\"1\", \"2\"]]\n\n 36 pass\n 1 fail");
    push(j, { status: "queued", now: "CI failed. The job waits for its turn." }); stop("ci-queued"); await wait(2500);
    ev("stage", { stage: "watch", status: "fail", note: "CI failed" });
    push(j, { status: "working", stage: "work", now: "Reads the log of the failed check" });
    ev("stage", { stage: "work", status: "start", note: "" });
    await type("think", "On Windows the file ends with a carriage return. The new code cuts it only on the last row, so the first row still has it. The fix belongs in one place.");
    stop("ci-failed");
    await tool("edit", "Cuts the carriage return in each row", "src/export/csv.ts", "", { ms: 300 });
    await tool("bash", "Runs all the tests", "bun test", tests(false), { ms: 2600 });
    ev("stage", { stage: "work", status: "pass", note: "1 file" });
    push(j, { stage: "check", now: "Runs the checks in a clean box" }); ev("stage", { stage: "check", status: "start", note: "" });
    await check("test", "bun run test", "pass", 1500, " 37 pass\n 0 fail");
    ev("stage", { stage: "check", status: "pass", note: "1 pass, 1 known" });
    push(j, { stage: "ship", now: "Pushes the fix to the pull request" }); ev("stage", { stage: "ship", status: "start", note: "" });
    await wait(900); ev("stage", { stage: "ship", status: "pass", note: "" });
    await watch(false);
  };
  // The five stages of a review, then the card. Gives true if the user selects "Fix these".
  const review_ = async () => {
    push(j, { status: "working", started_at: clock, stage: "read", now: "Reads the pull request" }); ev("stage", { stage: "read", status: "start", note: "" });
    await wait(1100); ev("note", { text: "The pull request comes from a fork. It has 2 earlier comments, and its CI passes." }); ev("stage", { stage: "read", status: "pass", note: "14 files, 2 comments" }); stop("read");
    push(j, { stage: "setup", now: "Clones the pull request" }); ev("stage", { stage: "setup", status: "start", note: "" });
    await tool("bash", "Clones the pull request", `git fetch origin pull/${j.number}/head`, "From github.com:" + j.repo + "\n * branch            refs/pull/318/head -> FETCH_HEAD", { ms: 900 });
    patches[j.id] = PATCH + PATCH2; push(j, { files: 2, added: 25, removed: 3 });
    await tool("bash", "Installs the dependencies", "bun install --frozen-lockfile", "214 packages installed [1.84s]", { ms: 1300 }); ev("stage", { stage: "setup", status: "pass", note: "bun, 214 packages" });
    push(j, { stage: "check", now: "Runs the checks on the pull request" }); ev("stage", { stage: "check", status: "start", note: "" }); stop("check");
    await check("typecheck", "bun run typecheck", "pass", 900, ""); await check("test", "bun run test", found.length > 4 ? "fail" : "pass", 1500, found.length > 4 ? " 36 pass\n 1 fail" : " 37 pass\n 0 fail"); await check("lint", "bun run lint", "known", 700, "1 problem");
    ev("stage", { stage: "check", status: found.length > 4 ? "fail" : "pass", note: found.length > 4 ? "Failed: test" : "2 pass, 1 known" });
    push(j, { stage: "review", now: "Reads the change" }); ev("stage", { stage: "review", status: "start", note: "" });
    await tool("read", "Reads keyboard.ts", "src/menu/keyboard.ts", "export function onMenuKey(e) {", { ms: 500 }); stop("review-early");
    await type("think", "The handler closes the menu on Escape. The event goes on to the search field, because nothing stops it. The search field also listens for Escape and clears itself. I will write a short test that shows it.");
    if (shots) { ev("shots", { views: SHOTS }); now("Tries the keyboard in the menu"); }
    for (const f of found) {
      await tool("bash", ["Opens the menu and presses Escape", "Closes the sub menu with the keyboard", "Reads the page as a screen reader", "Compares the two key handlers"][found.indexOf(f) % 4], f.command || "sed -n 60,90p " + f.path, f.output || "ok", { ok: !f.command, ms: 1300, says: "Tries the keyboard in the menu" });
      ev("finding", { value: { ...f, proof: "none", command: "", output: "" } }); await wait(900);
      if (f.command) { ev("finding", { value: f }); await wait(500); }
      if (f === found[1]) stop("review");
    }
    if (!found.length) await tool("bash", "Tries the keyboard in the menu", "npx playwright test menu", "12 passed (6.0s)", { ms: 1400 });
    ev("stage", { stage: "review", status: limit ? "fail" : "pass", note: limit ? "The time is over" : "" });
    push(j, { stage: "report", now: "Writes the review" }); ev("stage", { stage: "report", status: "start", note: "" });
    const v = limit ? "open" : verdictOf(found), [title, body] = SAYS[v], not_tested = found.length ? "The menu on a phone with a real screen reader." : "";
    ev("verdict", { verdict: v, text: body, not_tested, commit: COMMIT }); push(j, { verdict: v }); await wait(500);
    const card = { id: "c" + ++cardNo, job: j.id, kind: "review", title, body, evidence: "", input: null, created_at: clock, review: { verdict: v, not_tested, commit: COMMIT, findings: found },
      options: [{ id: "post", label: "Post the review", recommended: found.length > 0 }, ...(found.length ? [{ id: "fix", label: "Fix these", recommended: false }] : []), { id: "keep", label: "Keep it private", recommended: !found.length }] };
    let a = { id: choice, skip: ["f4"] };
    if (choice) { ev("card", { value: card }); clock += 20000; ev("answered", { card: card.id, choice, text: "" }); }
    else { quick = false; inbox.push(card); push(j, { status: "waiting", now: "Waits for your answer" }); emit(j, "card", { value: card }); a = await new Promise((r) => waits.set(card.id, r)); if (mine !== run || j.status === "stopped") throw "gone"; }
    ev("stage", { stage: "report", status: "pass", note: "" });
    if (a.id === "fix") {
      const left = found.filter((f) => !a.skip.includes(f.id)); ev("note", { text: `You selected "Fix these". I start to work on:\n${left.map((f) => "- " + f.title).join("\n")}` });
      push(j, { mode: "work", verdict: "", status: "queued", stage: "read", now: "Waits in the queue" }); if (!quick) await sleep(1200); return true;
    }
    push(j, { status: "done", ended_at: quick ? clock : Date.now(), ...(a.id === "post" ? { now: "The review is on GitHub", pr_url: j.url } : { now: "The review is ready" }) });
  };

  const tests = (fail) => Array.from({ length: 34 }, (_, i) => `✓ test/${["csv", "cart", "invoice", "dates", "menu"][i % 5]}.test.ts > case ${i + 1} [${(Math.random() * 9).toFixed(2)}ms]`).join("\n")
    + (fail ? "\n✗ test/csv.last-row.test.ts > keeps the last row [1.20ms]\n  expected 2 rows, got 1\n\n 34 pass\n 1 fail" : "\n\n 37 pass\n 0 fail\nRan 37 tests across 6 files. [412.00ms]");

  // A stage sends the work back.
  const again = async (stage, note) => {
    ev("stage", { stage, status: "fail", note }); push(j, { status: "working", stage: "work", now: "Works on the problems" });
    ev("stage", { stage: "work", status: "start", note: "" });
  };
  const repair = async (look, fix) => {
    await type("think", "The last line of the file is empty, and the old code kept it as a row. The new code drops it. I will look at the test again and change one line.");
    await tool("read", look, "test/upload.test.ts", "test(\"keeps an empty last line\", () => {", { ms: 700 });
    const call = "t" + ++callNo; turn(); now(fix);
    ev("tool", { call, name: "edit", title: fix, arg: "src/export/csv.ts" }); ev("edit", { call, path: "src/export/csv.ts", added: 9, removed: 3, patch: PATCH }); ev("tool_end", { call, ok: true, ms: 9, tail: "" }); await wait(700);
    stop("round2");
    await tool("bash", "Runs all the tests", "bun test", tests(false), { ms: 1800 });
    ev("stage", { stage: "work", status: "pass", note: "2 files" });
  };

  const ship = async () => {
    push(j, { stage: "ship", now: "Opens the pull request" });
    ev("stage", { stage: "ship", status: "start", note: "" });
    if (shots) {
      const takes = "Takes the screenshots";
      now(takes); await type("think", "The change touches the button and the new dialog. Vite can start with no network.");
      await tool("bash", "Starts the page and takes two pictures", "npx vite --port 5173 &\nshot http://localhost:5173/ export", 'export: ok, "Orders", http://localhost:5173/\n  text: Orders Export 3 rows', { ms: 1500, says: takes }); stop("shots");
      await tool("bash", "Takes the pictures after the change", "bash /tmp/shots.sh", "export: ok", { ms: 1500, says: takes }); await tool("bash", "Takes the pictures before the change", "bash /tmp/shots.sh", "export: ok", { ms: 1500, says: takes });
      ev("shots", { views: SHOTS }); now("Opens the pull request"); await wait(600);
    }
    await tool("bash", "Pushes the branch", `git push origin abduct/${j.number}-csv-last-row`, "To github.com:acme/orders.git\n * [new branch]      abduct/42-csv-last-row", { ms: 1100 });
    ev("stage", { stage: "ship", status: "pass", note: "" });
    if (ci) await watch(ci === "fail");
    push(j, { status: "done", now: ci ? "The pull request is open and its CI passes" : "The draft pull request is open", ended_at: quick ? clock : Date.now(), pr_url: `https://github.com/${j.repo}/pull/${j.number + 71}` });
  };

  try {
    if (j.mode === "review") { if (!(await review_())) return; card = null; }
    if (from === "ship") return await ship();
    push(j, { status: "working", started_at: clock, stage: "read", now: j.kind === "pr" ? "Reads the pull request" : "Reads the issue" });
    ev("stage", { stage: "read", status: "start", note: "" });
    await wait(900); ev("note", { text: "The issue is open. No other PR fixes it. You can push to this repository." });
    await wait(500); ev("stage", { stage: "read", status: "pass", note: "4 comments, 1 link" }); stop("read");

    push(j, { stage: "setup", now: "Clones the repository" });
    ev("stage", { stage: "setup", status: "start", note: "" });
    await tool("bash", "Clones the repository", `git clone https://github.com/${j.repo}`, "Cloning into 'repo'...\nremote: Enumerating objects: 4182, done.\nReceiving objects: 100% (4182/4182), 1.92 MiB, done.");
    await tool("bash", "Installs the dependencies", "bun install --frozen-lockfile", "bun install v1.3.2\n\n+ typescript@5.9.2\n+ eslint@9.31.0\n+ date-fns@4.1.0\n\n214 packages installed [1.84s]", { ms: 1700 });
    ev("note", { text: "The network is off now. The checks ran once on the clean code: test pass, lint fail." });
    await wait(400); ev("stage", { stage: "setup", status: "pass", note: "bun, 214 packages" }); stop("setup");

    push(j, { stage: "work", now: "Thinks about the problem" });
    ev("stage", { stage: "work", status: "start", note: "" });
    await type("think", "The issue says the last row is lost when the file has no newline at the end. So the parser probably splits on newlines and only pushes a row when it sees one. I need to find where rows are read, then write a test that shows the bug before I change anything.");
    await type("say", "I will find where the rows are read. Then I will write a test that shows the bug.");
    await tool("bash", "Searches for the CSV code", "grep -rn \"parseRows\\|toCsv\" src", "src/export/csv.ts:17:export function parseRows(text: string): Row[] {\nsrc/export/csv.ts:39:export function toCsv(rows: Row[]): string {\nsrc/import/upload.ts:22:  const rows = parseRows(await file.text());");
    await tool("read", "Reads csv.ts", "src/export/csv.ts:1-60", "import type { Row } from \"../types\";\n\nexport function parseRows(text: string): Row[] {\n  const rows: Row[] = [];\n  let start = 0;", { ms: 60 });
    await tool("read", "Reads upload.ts", "src/import/upload.ts", "export async function upload(file: File) {", { ms: 40 });
    stop("work-early");
    let call = "t" + ++callNo; turn(); now("Writes a test for the last row");
    ev("tool", { call, name: "edit", title: "Writes a test for the last row", arg: "test/csv.last-row.test.ts" });
    ev("edit", { call, path: "test/csv.last-row.test.ts", added: 16, removed: 0, patch: PATCH2 });
    ev("tool_end", { call, ok: true, ms: 12, tail: "" });
    patches[j.id] = PATCH2; push(j, { files: 1, added: 16, removed: 0 }); await wait(700);
    await tool("bash", "Runs the new test", "bun test test/csv.last-row.test.ts", tests(true), { ok: false, ms: 2600 });
    await type("say", "The test fails, so the bug is real. The loop pushes a row only when it finds a newline.");
    if (card) {
      const a = quick ? (() => { const c = makeCard(j, card); ev("card", { value: c }); clock += 9000; ev("answered", { card: c.id, choice: "a", text: "" }); return null; })() : await ask(j, card);
      if (!quick && !live()) throw "gone";
      if (a && /stop/.test(a.label || "")) { push(j, { status: "stopped", now: "You stopped the job", ended_at: Date.now() }); return; }
      now("Continues with your answer"); await wait(500);
    }
    call = "t" + ++callNo; turn(); now("Fixes the loop in csv.ts");
    ev("tool", { call, name: "edit", title: "Fixes the loop in csv.ts", arg: "src/export/csv.ts" });
    ev("edit", { call, path: "src/export/csv.ts", added: 9, removed: 3, patch: PATCH });
    ev("tool_end", { call, ok: true, ms: 9, tail: "" });
    patches[j.id] = PATCH + PATCH2; push(j, { files: 2, added: 25, removed: 3 }); await wait(700);
    stop("work");
    await tool("bash", "Runs all the tests", "bun test", tests(false), { ms: 3200 });
    ev("stage", { stage: "work", status: "pass", note: "2 files" });

    let round = 0;
    for (const bad of [...back, ""]) {
      round++;
      push(j, { stage: "check", now: "Runs the checks in a clean box" });
      ev("stage", { stage: "check", status: "start", note: "" }); stop("check");
      if (ends === "failed") {
        await check("test", "bun run test", "fail", 1500, "FAIL test/db.test.ts\n  connect ECONNREFUSED 127.0.0.1:5432\n\n 1 failed, 36 passed");
        ev("stage", { stage: "check", status: "fail", note: "The tests need a database that is not in the box." });
        push(j, { status: "failed", now: "The job failed", ended_at: quick ? clock : Date.now(), error: "The tests need a database that is not in the box." });
        return;
      }
      await check("typecheck", "bun run typecheck", "pass", 1300, "");
      await check("test", "bun run test", bad === "check" ? "fail" : "pass", 1900, bad === "check" ? "✗ test/upload.test.ts > keeps an empty last line [2.10ms]\n  expected 3 rows, got 2\n\n 36 pass\n 1 fail" : " 37 pass\n 0 fail");
      if (bad === "check") { await again("check", "Failed: test"); stop("again-check"); await repair("Reads the failed test", "Keeps an empty last line"); continue; }
      await check("lint", "bun run lint", "known", 900, "src/legacy/menu.js\n  12:3  error  'x' is never used  no-unused-vars\n\n1 problem");
      ev("note", { text: "lint fails on the clean code too. The PR will say so." });
      ev("stage", { stage: "check", status: "pass", note: "2 pass, 1 known" });
      // Abduct reviews one time, or never.
      if (!review || back.slice(0, round - 1).includes("review")) break;

      push(j, { stage: "review", now: "A second reader checks the change" });
      ev("stage", { stage: "review", status: "start", note: "" }); stop("review");
      await tool("bash", "Tests a file with only one line", "printf 'a,b' | bun run csv", "[[\"a\",\"b\"]]", { ms: 900 });
      if (bad === "review") {
        await tool("bash", "Tests a file with old Mac line ends", "printf 'a,b\\r1,2' | bun run csv", "[[\"a\",\"b\\r1\",\"2\"]]", { ok: false, ms: 1200 });
        ev("note", { text: "The review found problems:\n- A file with old Mac line ends becomes one row.\n- The test does not cover a file with only one line." });
        await again("review", "The review found problems"); stop("again-review");
        await repair("Reads the problems of the review", "Splits on each kind of line end"); continue;
      }
      await type("say", "The change does what the issue asks. It adds no other behaviour.");
      ev("stage", { stage: "review", status: "pass", note: "The review found no problems" });
      break;
    }

    stop("ship");
    await ship();
  } catch (x) { if (x !== "gone" && x !== "until") throw x; }
}

let busy = false;
async function pump() {
  if (busy) return; busy = true;
  const mine = run;
  try {
    for (;;) {
      const j = jobs.find((x) => x.status === "queued");
      if (!j || mine !== run) break;
      const n = jobs.indexOf(j);
      const work = play(j, { ends: n % 4 === 3 ? "failed" : "done", card: n % 2 ? null : "question" });
      // A job that waits for an answer does not block the line.
      await Promise.race([work, (async () => { while (mine === run && j.status !== "waiting") await sleep(200); })()]);
      if (mine === run) await sleep(1200);
    }
  } finally { if (mine === run) busy = false; }
}

function flood(j, n) {
  push(j, { status: "working", started_at: Date.now(), stage: "work", now: "Reads a very large log" });
  emit(j, "stage", { stage: "work", status: "start", note: "" });
  let i = 0; const mine = run;
  const go = () => {
    if (mine !== run) return;
    for (let k = 0; k < 50 && i < n; k++, i++) {
      const call = "f" + (i / 5 | 0);
      if (i % 5 === 0) emit(j, "tool", { call, name: "bash", title: `Step ${i / 5 + 1}`, arg: `sed -n ${i}p big.log` });
      else if (i % 5 < 3) emit(j, "tool_out", { call, text: `line ${i} of the log\n`.repeat(4) });
      else if (i % 5 === 3) emit(j, "tool_end", { call, ok: true, ms: 4, tail: `line ${i}\n` });
      else emit(j, "delta", { channel: "think", text: `word ${i} ` });
    }
    if (i < n) setTimeout(go, 16); else { emit(j, "note", { text: `end of ${n} events` }); push(j, { now: "Read the whole log" }); }
  };
  setTimeout(go, 1500);
}

function reset() {
  run++; busy = false; jobs = []; inbox = []; logs = {}; patches = {}; waits.clear(); jobNo = 11;
  ready = { model: true, gh: true, podman: true, box: true };
}
const past = async () => {
  await play(addJob(3, { created_at: Date.now() - 9e6 }), { quick: true });
  await play(addJob(1, { created_at: Date.now() - 8e6 }), { quick: true, ends: "failed", card: null });
};
const cardScene = (kind) => async () => {
  await past(); const j = addJob(0); await play(j, { quick: true, until: "work-early" }); addJob(2);
  openCard(kind === "key" ? null : j, kind); if (kind === "key") ready.model = false;
};
// The first part of the job is history. It starts to live at the watch.
const later = async (j, how) => { await play(j, { ...how, quick: true, until: "ship" }); setTimeout(() => play(j, { ...how, from: "ship" }), 2500 / speed); };
const revJob = (over = {}) => addJob(2, { mode: "review", ...over });
// The review is history until its card. Then it is live: each answer works.
const asked = async (how, j = revJob()) => { play(j, { quick: true, ...how }); while (!inbox.length) await Bun.sleep(5); return j; };
const TITLES = ["Export to PDF cuts long names", "Dark theme for the settings page", "Search finds nothing with an accent", "Upgrade the date library", "The cart forgets the coupon", "Slow start on Windows", "Add keyboard navigation to the menu", "Print view has no page numbers", "Login fails after a long pause", "Remove the old import screen"];
const scenes = {
  // A pull request in the beam of the UFO: the page gets the link itself, see the end of this file.
  choose: async () => { await past(); return "choose"; },
  review: async () => { const j = revJob(); play(j, {}); return j; },
  "review-work": async () => { const j = revJob(); await play(j, { quick: true, until: "review" }); return j; },
  "review-card": () => asked({ shots: true }),
  "review-home": async () => { await past(); await asked({ shots: true }); return null; },
  "review-many": () => asked({ found: MANY }),
  "review-clean": () => asked({ found: [] }),
  "review-limit": () => asked({ found: FINDINGS.slice(1, 3), limit: true }),
  "review-posted": async () => { const j = revJob(); await play(j, { quick: true, shots: true, choice: "post" }); return j; },
  "review-private": async () => { const j = revJob(); await play(j, { quick: true, choice: "keep" }); return j; },
  "review-to-fix": async () => { const j = revJob(); await play(j, { quick: true, choice: "fix", until: "work" }); return j; },
  thirty: async () => {
    for (let i = 0; i < 30; i++) {
      const review = i % 3 === 1, j = newJob(review ? "pr" : "issue", ["acme/orders", "acme/website", "tinker/kiln"][i % 3], 100 + i, TITLES[i % 10], { mode: review ? "review" : "work", created_at: Date.now() - (31 - i) * 36e5 });
      await play(j, { quick: true, card: null, ends: i % 11 === 5 ? "failed" : "done", choice: i % 2 ? "post" : "keep", found: [FINDINGS, [], FINDINGS.slice(1), FINDINGS.slice(3)][i % 4] }); push(j, { ended_at: Date.now() - (30 - i) * 36e5 });
    }
  },
  empty: async () => {},
  idle: past,
  busy: async () => { await past(); const j = addJob(0); addJob(2); addJob(1); await play(j, { quick: true, until: "work" }); },
  // The pull request is open and CI runs. The checks end after some seconds, then the job is done.
  watching: async () => { await past(); const j = addJob(0); await play(j, { quick: true, until: "watch", ci: "pass" }); return null; },
  "watching-job": async () => { const j = addJob(0); await play(j, { quick: true, until: "watch", ci: "pass" }); return j; },
  "ci-pass": async () => { const j = addJob(0); later(j, { card: null, ci: "pass" }); return j; },
  "ci-fixed": async () => { const j = addJob(0); later(j, { card: null, ci: "fail" }); return j; },
  "ci-queued": async () => { await past(); const j = addJob(0); await play(j, { quick: true, until: "ci-queued", ci: "fail" }); return null; },
  "ci-failed": async () => { const j = addJob(0); await play(j, { quick: true, until: "ci-failed", ci: "fail" }); return j; },
  live: async () => { const j = addJob(0); addJob(2); pump(); return j; },
  still: async () => { const j = addJob(0); await play(j, { quick: true, until: "work" }); return j; },
  done: async () => { const j = addJob(0); await play(j, { quick: true }); return j; },
  // The screenshots: at work, and complete.
  shots: async () => { const j = addJob(0); await play(j, { quick: true, shots: true, card: null }); return j; },
  "shots-work": async () => { const j = addJob(0); await play(j, { quick: true, shots: true, card: null, until: "shots" }); return j; },
  failed: async () => { const j = addJob(0); await play(j, { quick: true, ends: "failed" }); return j; },
  // The states of the lab.
  queued: async () => { const a = addJob(0); await play(a, { quick: true, until: "work" }); return addJob(2); },
  check: async () => { const j = addJob(0); await play(j, { quick: true, until: "check" }); return j; },
  "work-review": async () => { const j = addJob(0); await play(j, { quick: true, until: "review" }); return j; },
  round2: async () => { const j = addJob(0); await play(j, { quick: true, card: null, back: ["check"], until: "round2" }); return j; },
  "review-back": async () => { const j = addJob(0); await play(j, { quick: true, card: null, back: ["check", "review"], until: "again-review" }); return j; },
  "review-found": async () => { const j = addJob(0); await play(j, { quick: true, card: null, back: ["review"], until: "round2" }); return j; },
  "review-off": async () => { const j = addJob(0); await play(j, { quick: true, review: false }); return j; },
  rounds: async () => { const j = addJob(0); await play(j, { quick: true, back: ["check", "review"], ci: "pass" }); return j; },
  // It starts at once and goes back two times. Nothing asks.
  back: async () => { const j = addJob(0); play(j, { card: null, back: ["check", "review"], ci: "fail" }); return j; },
  stopped: async () => { const j = addJob(0); await play(j, { quick: true, until: "work" }); emit(j, "note", { text: "You stopped the job." }); push(j, { status: "stopped", now: "You stopped this job", ended_at: Date.now() }); return j; },
  pr: async () => { const j = addJob(2, { title: "Add keyboard navigation to the menu, to the sub menus, to the language switch and to the search field, and keep the focus ring visible in the dark theme and in the high contrast theme of Windows" }); await play(j, { quick: true, card: null, until: "work" }); push(j, { now: "Compares how the menu, the sub menus and the search field move the focus in the old and the new code" }); return j; },
  waiting: async () => { await cardScene("question")(); return jobs[2]; },
  many: async () => { await cardScene("diff")(); openCard(null, "key"); openCard(jobs[2], "budget"); },
  broken: async () => { ready.podman = false; setTimeout(() => { ready.podman = true; tellReady(); }, 8000); },
  flood: async () => { const j = addJob(0); flood(j, 5000); return j; },
  // The stream breaks every 4 seconds.
  cut: async () => { const j = addJob(0); pump(); const mine = run; const t = setInterval(() => { if (mine !== run) return clearInterval(t); for (const c of clients) try { c.close(); } catch {} clients.clear(); }, 4000); return j; },
};
for (const k in cardKinds) scenes[k] = cardScene(k);

// ---- http

const json = (v, status = 200) => Response.json(v, { status });
reset(); await scenes.idle();

Bun.serve({
  hostname: "127.0.0.1", port, idleTimeout: 0,
  async fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    if (path === "/" && url.searchParams.has("scene")) {
      const s = scenes[url.searchParams.get("scene")];
      if (!s) return new Response("scenes: " + Object.keys(scenes).join(" "), { status: 404 });
      reset(); const j = await s();
      return new Response(null, { status: 302, headers: { Location: j === "choose" ? "/?choose" : j ? "/#" + j.id : "/" } });
    }
    if (path === "/api/state") return json({ seq, ready, jobs, inbox });
    if (path === "/api/events") {
      let me, beat;
      return new Response(new ReadableStream({
        start(c) { me = c; clients.add(c); c.enqueue(enc.encode(": hi\n\n")); beat = setInterval(() => { try { c.enqueue(enc.encode(": beat\n\n")); } catch { clearInterval(beat); } }, 15000); },
        cancel() { clients.delete(me); clearInterval(beat); },
      }), { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
    }
    const shot = path.match(/^\/api\/jobs\/[^/]+\/shots\/(\d+-\d+-(?:before|after)\.png)$/);
    if (shot) return new Response(drawing(shot[1]), { headers: { "Content-Type": "image/svg+xml" } });
    const m = path.match(/^\/api\/jobs\/([^/]+)(\/diff)?$/);
    if (m) {
      const j = jobs.find((x) => x.id === m[1]);
      if (!j) return json({ error: "No such job." }, 404);
      return m[2] ? new Response(patches[j.id], { headers: { "Content-Type": "text/plain; charset=utf-8" } }) : json({ job: j, events: logs[j.id] });
    }
    if (req.method === "POST") {
      if (req.headers.get("X-Abduct") !== "1") return json({ error: "Missing header." }, 403);
      const b = await req.json();
      if (path === "/api/drop") {
        const g = String(b.url).match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)/);
        if (!g) return json({ error: "This is not a GitHub issue or pull request." }, 400);
        // A pull request needs a mode, and an issue is always work.
        if (g[2] === "pull" && !["work", "review"].includes(b.mode)) return json({ error: "Review it, or work on it?", choose: true }, 400);
        if (g[2] === "issues" && b.mode === "review") return json({ error: "Abduct reviews pull requests, not issues." }, 400);
        await sleep(900);
        if (g[3] === "404") return json({ error: "GitHub has no issue with this number." }, 400);
        const known = sampleJobs.find((s) => s[1] === g[1] && s[2] === +g[3]);
        const j = newJob(g[2] === "pull" ? "pr" : "issue", g[1], +g[3], known ? known[3] : "Make the export button work on small screens", { mode: b.mode || "work" });
        push(j); pump();
        return json({ job: j });
      }
      if (path === "/api/answer") {
        const i = inbox.findIndex((c) => c.id === b.card);
        if (i < 0) return json({ error: "This card is closed." }, 400);
        if (inbox[i].review) {
          const ids = inbox[i].review.findings.map((f) => f.id), skip = b.skip || [];
          if (skip.some((id) => !ids.includes(id))) return json({ error: "There is no such finding." }, 400);
          if (b.choice === "fix" && skip.length >= ids.length) return json({ error: "Keep a finding to fix." }, 400);
        }
        const [card] = inbox.splice(i, 1), j = jobs.find((x) => x.id === card.job) || null;
        const opt = card.options.find((o) => o.id === b.choice);
        emit(j, "answered", { card: card.id, choice: b.choice, text: card.input?.secret ? "" : b.text || "" });
        if (card.kind === "key") { ready.model = true; tellReady(); }
        const w = waits.get(card.id); waits.delete(card.id);
        if (w) w({ id: b.choice, skip: b.skip || [], label: opt?.label, text: b.text });
        else if (j) push(j, { status: "working", now: "Continues with your answer" });
        return json({ ok: true });
      }
      if (path === "/api/stop") {
        const j = jobs.find((x) => x.id === b.job);
        if (!j) return json({ error: "No such job." }, 404);
        for (const c of inbox.filter((c) => c.job === j.id)) { emit(j, "answered", { card: c.id, choice: "stop", text: "" }); waits.get(c.id)?.({ label: "stop" }); waits.delete(c.id); }
        inbox = inbox.filter((c) => c.job !== j.id);
        push(j, { status: "stopped", now: "You stopped the job", ended_at: Date.now() });
        setTimeout(pump, 500);
        return json({ ok: true });
      }
    }
    if (path === "/klectr.wasm" && process.env.NO_WASM) return new Response("", { status: 404 });
    // The scene `choose`: a small script gives the page a link, as a person who pastes it.
    if (path === "/" && url.searchParams.has("choose")) return new Response((await Bun.file(join(web, "index.html")).text()).replace("</head>", '<script type="module" src="dev/choose.js"></script></head>'), { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP, "Cache-Control": "no-store" } });
    const file = Bun.file(join(web, normalize(path === "/" ? "/index.html" : path)));
    if (!(await file.exists())) return new Response("not found", { status: 404 });
    return new Response(file, { headers: { "Content-Security-Policy": CSP, "Cache-Control": "no-store" } });
  },
});
console.log(`mock abduct: http://127.0.0.1:${port}/  scenes: ${Object.keys(scenes).join(" ")}`);
