// Measures the CPU use of the page: the whole headless Chrome, as a part of one core, with the part of each process.
//   bun web2/dev/cpu.mjs [--rounds 3] [--secs 8] [--only idle,live] [--web FOLDER] [--profile idle]
// It starts its own mock factory and its own Chrome. `--web` measures another copy of web2/, or two copies, one after the other in
// each round: --web old/web2,web2. Then other work on the computer disturbs both in the same way.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const arg = (name, or) => { const i = process.argv.indexOf("--" + name); return i < 0 ? or : process.argv[i + 1]; };
const rounds = +arg("rounds", 3), secs = +arg("secs", 8), webs = arg("web", join(import.meta.dir, "..")).split(",").map((w) => resolve(w)), only = arg("only", "").split(",").filter(Boolean), profile = arg("profile", "");
const [W, H, SCALE] = arg("size", "1440x900x2").split("x").map(Number);
const wait = (ms) => Bun.sleep(ms);

// ---- time of a process and all its children, by type

const stat = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, "utf8"), f = s.slice(s.lastIndexOf(")") + 2).split(" "); return { parent: +f[1], ticks: +f[11] + +f[12] }; };
function times(root) {
  const all = new Map(), out = { browser: 0, renderer: 0, gpu: 0, other: 0 };
  for (const d of readdirSync("/proc")) if (/^\d+$/.test(d)) try { all.set(+d, stat(d)); } catch {}
  for (const [pid, p] of all) {
    let q = pid; while (q && q !== root) q = all.get(q)?.parent;
    if (q !== root) continue;
    let cmd = ""; try { cmd = readFileSync(`/proc/${pid}/cmdline`, "utf8"); } catch {}
    const type = pid === root ? "browser" : (cmd.match(/--type=([\w-]+)/) || [])[1];
    out[type === "gpu-process" ? "gpu" : type in out ? type : "other"] += p.ticks * 10;
  }
  return out;
}

// ---- Chrome

async function chrome() {
  const dir = mkdtempSync(join(tmpdir(), "factory-cpu-")), port = 9300 + Math.floor(Math.random() * 400);
  const p = spawn("google-chrome", ["--headless=new", "--no-first-run", "--mute-audio", `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, `--window-size=${W},${H}`,
    ...(process.env.GPU || "--ignore-gpu-blocklist --enable-gpu --use-gl=angle --use-angle=gl-egl").split(" "), "about:blank"], { stdio: "ignore" });
  let page; for (let i = 0; i < 100 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {} await wait(100); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const asked = new Map(), heard = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { asked.get(d.id)?.(d.result); asked.delete(d.id); } else heard.push(d); };
  const cmd = (method, params = {}) => new Promise((r) => { asked.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cmd("Page.enable"); await cmd("Runtime.enable");
  await cmd("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
  await cmd("Emulation.setFocusEmulationEnabled", { enabled: true });      // as the window that the user works in
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: "try{sessionStorage.setItem('factory-quality','0')}catch{}" });   // the best picture, always
  return { pid: p.pid, cmd, heard, port,
    js: async (e) => (await cmd("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }))?.result?.value,
    go: (u) => cmd("Page.navigate", { url: base + u }),
    close: async () => { ws.close(); const over = new Promise((r) => p.on("exit", r)); p.kill(); await over; await wait(200); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } };
}

// ---- the states. Each one starts from a fresh page.

const round = async (b, t) => { const a = t / 420; await b.cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x: W * .45 + Math.cos(a) * W * .32, y: H * .5 + Math.sin(a * 1.3) * H * .32 }); };
const states = {
  // The user moves the pointer all the time.
  pointer: { scene: "busy", settle: 3000, each: round },
  // One job runs, the user looks at it. One real event after another.
  live: { scene: "busy", settle: 3000, job: true },
  // The home page, somebody was here a moment ago.
  active: { scene: "idle", settle: 3000 },
  busy: { scene: "busy", settle: 3000 },
  watch: { scene: "watching", settle: 6000 },
  // 20 s after the last input.
  idle: { scene: "idle", settle: 23000 },
  asleep: { scene: "idle", settle: 24000, sleep: 1000 },
  // Chrome itself, with an empty page: nothing can go below this.
  chrome: { blank: true, settle: 24000 },
  hidden: { scene: "busy", settle: 3000, hide: true },
};

async function one(name) {
  const s = states[name], b = await chrome();
  if (s.sleep) await b.cmd("Page.addScriptToEvaluateOnNewDocument", { source: `try{sessionStorage.setItem("factory-sleep-ms","${s.sleep}")}catch{}` });
  if (!s.blank) await b.go("/?scene=" + (s.job ? "live" : s.scene)); await wait(s.settle);
  if (s.hide) { await b.cmd("Emulation.setFocusEmulationEnabled", { enabled: false }); await b.cmd("Page.setWebLifecycleState", { state: "active" }); await fetch(`http://127.0.0.1:${b.port}/json/new?about:blank`, { method: "PUT" }); await wait(1500); }
  await b.js(s.blank ? "window.S = { stats: () => ({ frames: 0 }) }; 0" : `import("./stage.js").then((s) => { window.S = s; })`);
  if (profile) { await b.cmd("Profiler.enable"); await b.cmd("Profiler.start"); }
  const f0 = await b.js("S.stats().frames"), c0 = times(b.pid), t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) { if (s.each) await s.each(b, Date.now() - t0); await wait(s.each ? 14 : 250); }
  const c1 = times(b.pid), d = Date.now() - t0, f1 = await b.js("S.stats().frames"), hidden = await b.js("document.hidden"), kind = await b.js("S.stats().painter");
  if (profile) { const { profile: p } = await b.cmd("Profiler.stop"); show(p, d); }
  await b.close();
  const part = Object.fromEntries(Object.keys(c0).map((k) => [k, (c1[k] - c0[k]) / d * 100]));
  return { cpu: Object.values(part).reduce((x, y) => x + y), fps: (f1 - f0) / d * 1000, ...part, hidden, kind };
}

function show(p, ms) {
  const own = new Map(), step = p.timeDeltas; const nodes = new Map(p.nodes.map((n) => [n.id, n]));
  p.samples.forEach((s, i) => { const n = nodes.get(s).callFrame, k = `${n.functionName || "(anonymous)"} ${n.url.split("/").pop()}:${n.lineNumber + 1}`; own.set(k, (own.get(k) || 0) + step[i] / 1000); });
  for (const [k, v] of [...own].sort((a, b) => b[1] - a[1]).slice(0, 24)) console.log((v / ms * 100).toFixed(2).padStart(7) + "%  " + k);
}

let base = "";
const mocks = [];
for (const web of webs) {
  const port = 4710 + mocks.length + Math.floor(Math.random() * 60), at = `http://127.0.0.1:${port}`;
  mocks.push({ web, at, run: spawn("bun", [join(web, "dev/mock.js"), String(port)], { stdio: "ignore" }), got: {} });
  for (let i = 0; i < 50; i++) { try { await fetch(at + "/api/state"); break; } catch { await wait(100); } }
}
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
try {
  const names = profile ? [profile] : only.length ? only : Object.keys(states), n = profile ? 1 : rounds;
  for (let r = 0; r < n; r++) for (const name of names) for (const m of mocks) {
    base = m.at; const x = await one(name);
    if (name === "hidden" && !x.hidden) console.log("note: this Chrome did not hide the page");
    (m.got[name] ||= []).push(x);
  }
  for (const { web, got } of mocks) {
    console.log(`\n${web}\n${W}x${H} at ${SCALE}, ${secs} s, median of ${n}, load ${readFileSync("/proc/loadavg", "utf8").split(" ")[0]}, ${got[names[0]][0].kind}`);
    console.log("state     cpu%   (all rounds)            fps   renderer  gpu   browser  other");
    for (const name of names) { const m = (k) => median(got[name].map((x) => x[k])).toFixed(1); console.log(`${name.padEnd(9)} ${m("cpu").padStart(5)}  (${got[name].map((x) => x.cpu.toFixed(1)).join(" ")})`.padEnd(40), m("fps").padStart(5), m("renderer").padStart(8), m("gpu").padStart(7), m("browser").padStart(7), m("other").padStart(6)); }
  }
} finally { for (const m of mocks) m.run.kill(); }
