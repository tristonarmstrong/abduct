// Small helpers. All data goes to the page as text, never as HTML.

export const $ = (id) => document.getElementById(id);
export const calmMotion = matchMedia("(prefers-reduced-motion: reduce)");

// h("p.note", {title: "x"}, "text", node)
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split(".");
  const n = document.createElement(name || "div");
  if (cls.length) n.className = cls.join(" ");
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== "list") n[k] = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}

export function put(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

// The icon in a status seal. `name` is a symbol in index.html, or null for no mark.
export function mark(node, name) {
  name = name || "";
  if (node.dataset.mark === name) return;
  node.dataset.mark = name; node.replaceChildren();
  if (!name) return;
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u); node.append(s);
}

// Only https links to github.com become links.
export function safeLink(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "github.com" && !u.username && !u.port ? u.href : null;
  } catch { return null; }
}

export function outLink(url, text, cls = "a.out") {
  const href = safeLink(url);
  if (!href) return h("span", null, text);
  const a = h(cls, { href, target: "_blank", rel: "noopener noreferrer" }, text);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M2.25 9.75 9.5 2.5M4.25 2.25H9.75V7.75");
  svg.append(p);
  a.append(" ", svg);
  return a;
}

// owner/name/issues/12 or owner/name/pull/12, and nothing else.
export function workLink(text) {
  const m = String(text).trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/(issues|pull)\/(\d+)(?:[/?#]\S*)?$/i);
  return m ? `https://github.com/${m[1]}/${m[2]}/${m[3].toLowerCase()}/${m[4]}` : null;
}

export function span(ms) {
  if (ms == null || ms < 0) ms = 0;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1)} s`;
  if (s < 60) return `${Math.floor(s)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${Math.floor(s % 60)} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function ago(at) {
  const m = Math.floor((Date.now() - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} h ago`;
  return `${Math.floor(m / 1440)} d ago`;
}

export const money = (n) => "$" + (n || 0).toFixed(2);
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Terminal text without colour codes. "\r" starts the line again.
export function plain(text) {
  return text
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-_]/g, "")
    .replace(/\r+\n/g, "\n")
    .replace(/[^\n]*\r(?=[^\n])/g, "")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
}

// A patch as rows. Text says + and −, so colour is not the only sign. `lines` adds the line numbers of the new file.
export function diffRows(patch, limit = Infinity, lines = false) {
  const box = h("div.diff"), wide = h("div.wide"), num = (v) => lines && h("s", null, v == null ? "" : String(v));
  box.append(wide);
  let n = 0, more = 0, at = 0, inside = false;
  const all = patch.replace(/\n$/, "").split("\n");
  for (let i = 0; i < all.length; i++) {
    const line = all[i];
    // "--- " can also be a removed line, so look at the next line too.
    if (/^diff --git /.test(line) || (/^--- /.test(line) && /^\+\+\+ /.test(all[i + 1] || ""))) inside = false;
    if (line[0] === "@") inside = true;
    else if (!inside && /^(diff --git|index |--- |\+\+\+ |new file|deleted file|similarity|dissimilarity|old mode|new mode|rename |copy |Binary files )/.test(line)) continue;
    if (n >= limit) { more++; continue; }
    n++;
    const c = line[0];
    if (c === "@") { const m = line.match(/^@@ -\S+ \+(\d+)\S* @@ ?(.*)/); if (m) at = +m[1]; if ((m && m[2]) || wide.childElementCount) wide.append(h("div.at", null, (m && m[2]) || "⋯")); }
    else if (c === "+") wide.append(h("div.add", null, num(at++), h("i", null, "+"), line.slice(1) || " "));
    else if (c === "-") wide.append(h("div.del", null, num(null), h("i", null, "−"), line.slice(1) || " "));
    else if (c !== "\\") wide.append(h("div", null, num(at++), h("i", null, " "), line.slice(1) || " "));
  }
  return { box, more, count: n };
}

// Split one patch into files.
export function patchFiles(patch) {
  const out = [];
  for (const part of patch.split(/^(?=diff --git )/m)) {
    if (!part.trim()) continue;
    const add = part.match(/^\+\+\+ (?:b\/)?(.+)$/m), old = part.match(/^--- (?:a\/)?(.+)$/m), git = part.match(/^diff --git a\/(.+?) b\//);
    const path = add && add[1] !== "/dev/null" ? add[1] : old ? old[1] : git ? git[1] : "patch";
    const text = part.slice(Math.max(0, part.search(/^@@/m)));
    out.push({ path, gone: !!add && add[1] === "/dev/null", fresh: !!old && old[1] === "/dev/null", patch: part,
      added: (text.match(/^\+(?!\+\+ b\/)/gm) || []).length, removed: (text.match(/^-(?!-- a\/)/gm) || []).length });
  }
  return out;
}

export async function post(path, body) {
  let res, data = {};
  try { res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-Abduct": "1" }, body: JSON.stringify(body) }); }
  catch { throw new Error("The abduct does not answer."); }
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data.error || "That did not work. Try again.");
  return data;
}
