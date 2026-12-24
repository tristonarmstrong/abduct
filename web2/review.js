// The findings of a code review: on the card, where each one has a checkbox, and in the details, where they are only text.
import { h, put, plain, plural, calmMotion } from "./dom.js";
import { PROOFS, groupsOf, placeOf } from "./stages.js";
import { play, PRESS } from "./sfx.js";

let no = 0;
const pre = (name, text, cls = "") => h("section", null, h("h5", null, name), h("pre.out" + cls, { tabIndex: 0, role: "region", "aria-label": name }, text));
const text = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));

// What a click on a finding opens: the words, the fix, and the proof after one more click.
export function insideOf(f) {
  const command = text(f.command).trim(), output = plain(text(f.output)).trimEnd(), id = "proof-" + ++no;
  const proof = (command || output) && h("div.proof", { id, hidden: true }, command && pre("Command", command, ".arg"), pre("Output", output || "No output."));
  const show = proof && h("button.quiet", { type: "button", "aria-expanded": "false", "aria-controls": id, onclick: () => {
    proof.hidden = !proof.hidden; put(show, proof.hidden ? "Show the proof" : "Hide the proof"); show.setAttribute("aria-expanded", String(!proof.hidden)); play(PRESS, { loud: .7 });
    if (!proof.hidden) proof.scrollIntoView({ block: "nearest", behavior: calmMotion.matches ? "auto" : "smooth" });
  } }, "Show the proof");
  return [h("p", null, text(f.text)), f.fix && h("p.fix", null, h("b", null, "The fix. "), text(f.fix)),
    h("p.shown", null, h("span", { "data-proof": f.proof in PROOFS ? f.proof : "none" }, PROOFS[f.proof] || PROOFS.none), show), proof];
}

export class Findings {
  // `picks`: each finding has a checkbox, and `change` hears about it.
  constructor({ picks = false, change = () => {} } = {}) {
    this.picks = picks; this.change = change; this.off = new Set(); this.rows = new Map(); this.groups = new Map(); this.box = h("div.finds"); this.list = [];
  }
  get kept() { return this.list.filter((f) => !this.off.has(f.id)); }

  // A finding that is on the page keeps its place and stays open. Only what is new moves in.
  set(list) {
    this.list = list; const first = !this.rows.size, groups = groupsOf(list), ids = new Set(list.map((f) => f.id));
    const order = (parent, nodes) => { nodes.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null); }); while (parent.children.length > nodes.length) parent.lastChild.remove(); };
    order(this.box, groups.map((g) => {
      let s = this.groups.get(g.id);
      if (!s) { const name = "group-" + ++no; this.groups.set(g.id, (s = { count: h("span"), ul: h("ul") })); s.node = h("section.group", { "data-severity": g.id, "aria-labelledby": name }, h("h3", { id: name }, h("i"), g.name, " ", s.count), s.ul); }
      put(s.count, String(g.list.length)); order(s.ul, g.list.map((f) => this.row(f, !first)));
      return s.node;
    }));
    for (const id of this.rows.keys()) if (!ids.has(id)) this.rows.delete(id);
  }

  row(f, fresh) {
    let r = this.rows.get(f.id); const facts = JSON.stringify(f);
    if (!r) {
      const id = "finding-" + ++no; r = { open: false }; this.rows.set(f.id, r);
      r.title = h("span.what"); r.path = h("code"); r.later = h("small", { hidden: true }, "follow-up PR"); r.body = h("div.within", { id, hidden: true });
      r.head = h("button.line", { type: "button", "aria-expanded": "false", "aria-controls": id, onclick: () => { r.open = !r.open; r.body.hidden = !r.open; r.head.setAttribute("aria-expanded", String(r.open)); r.node.toggleAttribute("data-open", r.open); play(PRESS, { loud: .7 }); } }, r.title, r.later, r.path);
      if (this.picks) r.tick = h("input", { type: "checkbox", checked: true, onchange: () => { r.tick.checked ? this.off.delete(f.id) : this.off.add(f.id); r.node.toggleAttribute("data-off", !r.tick.checked); play(PRESS, { loud: .7 }); this.change(); } });
      r.node = h("li.finding", null, r.tick && h("label.tick", null, r.tick, h("i")), r.head, r.body);
      if (fresh && !calmMotion.matches) r.node.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
    }
    if (r.facts !== facts) {
      r.facts = facts; put(r.title, text(f.title)); const at = placeOf(f), cut = at.lastIndexOf("/") + 1; r.path.replaceChildren(...(cut ? [h("span", null, at.slice(0, cut))] : []), h("span", null, at.slice(cut))); r.path.title = placeOf(f); r.path.hidden = !f.path; r.later.hidden = f.place !== "later";
      if (r.tick) r.tick.setAttribute("aria-label", `Keep: ${text(f.title)}`);
      r.body.replaceChildren(...insideOf(f).filter(Boolean));
    }
    return r.node;
  }
}
export const countOf = (n) => (n ? plural(n, "finding") : "no findings");
