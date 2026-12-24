#!/usr/bin/node
// shot URL NAME [options]: writes one picture to /tmp/shots/NAME.png and says what is on the page.
// In a script: const { shot } = require("shot"); await shot("name", async (page) => { ... }, { width: 390 });
const fs = require("fs");
// The tool lives in the repository. The box installs playwright-core in /opt/shot, and a harness can run this
// file on a host with that same install and no other setup.
const { chromium } = (() => { try { return require("playwright-core"); } catch (e) { return require("/opt/shot/node_modules/playwright-core"); } })();
const DIR = "/tmp/shots", STEP = 10000, START = 40000;
const CHROMIUM = [process.env.SHOT_CHROMIUM, "/usr/lib64/chromium-browser/headless_shell", "/usr/lib/chromium/headless_shell", "/usr/bin/chromium-headless-shell", "/usr/bin/chromium-browser", "/usr/bin/chromium"].filter(Boolean).find((path) => fs.existsSync(path));
const HELP = `shot URL NAME [options], in this order:
  --width N --height N   size of the window (1280 x 800)
  --dark                 dark color scheme
  --full                 the complete page, not only the window
  --only SELECTOR        only this element
  --click SELECTOR  --fill SELECTOR=TEXT  --press KEY  --wait SELECTOR`;

async function shot(name, steps, o = {}) {
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) throw new Error("NAME must have only a-z, 0-9 and -");
  fs.mkdirSync(DIR, { recursive: true });
  const file = `${DIR}/${name}.png`, missing = `${DIR}/${name}.missing`, errors = [];
  for (const f of [file, missing]) fs.rmSync(f, { force: true });
  const browser = await chromium.launch(CHROMIUM ? { executablePath: CHROMIUM } : {});
  let status = 0;
  try {
    const page = await browser.newPage({ viewport: { width: o.width || 1280, height: o.height || 800 }, deviceScaleFactor: 2, colorScheme: o.dark ? "dark" : "light", locale: "en-US", timezoneId: "UTC", reducedMotion: "reduce" });
    page.setDefaultTimeout(STEP);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("response", (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status(); });
    // The server can need some seconds to start. After one server that does not start, the next picture does not wait.
    const go = page.goto.bind(page), down = `${DIR}/.down`, end = Date.now() + (fs.existsSync(down) ? 1000 : START);
    page.goto = async (url, opts) => {
      for (;;) {
        try { const r = await go(url, { waitUntil: "load", timeout: 30000, ...opts }); if (!r) status ||= 200; return r; }
        catch (e) {
          if (!/ERR_CONNECTION|ERR_EMPTY_RESPONSE|ERR_SOCKET/.test(e.message)) throw e;
          if (Date.now() > end) { fs.writeFileSync(down, ""); throw e; }
          await page.waitForTimeout(300);
        }
      }
    };
    await steps(page);
    if (status >= 400) throw new Error(`the page answers with status ${status}`);
    await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const how = { path: file, animations: "disabled", caret: "hide" };
    if (o.only) await page.locator(o.only).first().screenshot(how);
    else if (o.full) await page.screenshot({ ...how, clip: { x: 0, y: 0, width: o.width || 1280, height: Math.min(4000, await page.evaluate(() => Math.max(document.documentElement.scrollHeight, innerHeight))) }, fullPage: true });
    else await page.screenshot(how);
    const text = (await page.evaluate(() => document.body ? document.body.innerText : "")).replace(/\s+/g, " ").trim();
    console.log(`${name}: ok, "${await page.title()}", ${page.url()}\n  text: ${text.slice(0, 500) || "NONE. Is the page empty?"}`);
  } catch (e) {
    // The page is there, but not this view of it.
    if (status) fs.writeFileSync(missing, "");
    process.exitCode = 1;
    console.log(`${name}: NO PICTURE. ${e.message.split("\n").slice(0, 3).join(" ")}`);
  } finally {
    for (const e of errors.slice(0, 5)) console.log(`  page error: ${e.slice(0, 300)}`);
    await browser.close();
  }
}
module.exports = { shot };

if (require.main === module) {
  const [url, name, ...rest] = process.argv.slice(2), o = {}, steps = [];
  const bad = (why) => { console.log(`${why}\n${HELP}`); process.exit(2); };
  if (!name || name.startsWith("-")) bad("URL and NAME are necessary.");
  while (rest.length) {
    const flag = rest.shift();
    if (flag === "--full" || flag === "--dark") { o[flag.slice(2)] = true; continue; }
    const v = rest.shift();
    if (v === undefined) bad(`${flag} needs a value.`);
    if (flag === "--width" || flag === "--height") { o[flag.slice(2)] = Math.min(2000, Math.max(200, +v || 0)); }
    else if (flag === "--only") o.only = v;
    else if (flag === "--click") steps.push((p) => p.locator(v).first().click());
    else if (flag === "--press") steps.push((p) => p.keyboard.press(v));
    else if (flag === "--wait") steps.push((p) => p.locator(v).first().waitFor().catch((e) => {
      // The old code often does not have what the change adds. The picture must show that page, not say that the view is new.
      if (!process.env.SHOT_OLD || e.name !== "TimeoutError") throw e;
      console.log(`${name}: the old code does not show ${v}`);
    }));
    else if (flag === "--fill") { const i = v.lastIndexOf("="); steps.push((p) => p.locator(v.slice(0, i)).first().fill(v.slice(i + 1))); }
    else bad(`There is no option ${flag}.`);
  }
  shot(name, async (p) => { await p.goto(url); for (const s of steps) await s(p); }, o).catch((e) => bad(e.message));
}
