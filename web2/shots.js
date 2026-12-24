// The screenshots of a change: before and after, side by side. A click shows one picture in full size.
import { h, put } from "./dom.js";
import { shotList, shotUrl } from "./log.js";
import { play, PRESS } from "./sfx.js";

export function shotsView(it) {
  const list = shotList(it);
  const side = (v, when, none) => {
    const i = list.findIndex((p) => p.url === shotUrl(it.job, when === "Before" ? v.before : v.after));
    if (i < 0) return h("div.shot.none", null, h("span", null, when), h("p", null, none));
    const img = h("img", { src: list[i].url, alt: `${v.caption}, ${list[i].when.toLowerCase()}`, loading: "lazy", decoding: "async", onerror: () => img.replaceWith(h("p", null, "The picture does not load.")) });
    return h("button.shot", { type: "button", onclick: () => large(list, i), "aria-label": `${v.caption}, ${list[i].when.toLowerCase()}. Show it large.` }, h("span", null, list[i].when), img);
  };
  return h("div.shots", null, it.views.map((v) => h("section", null, h("h4", null, v.caption),
    v.same ? h("div.pair", null, side(v, "After", ""), h("p.s-more", null, "This view looks the same before and after the change."))
      : h("div.pair", null, side(v, "Before", v.fresh ? "This view is new." : "No picture"), side(v, "After", "No picture")))));
}

// One picture on the full page. The arrow keys go through all pictures, so before and after change in place.
export function large(list, i) {
  if (!list.length) return;
  play(PRESS);
  const name = h("h2", { id: "large-name" }), sum = h("p.facts", { role: "status" }, h("b"), h("span")), img = h("img");
  const go = (step) => {
    i = (i + step + list.length) % list.length;
    const p = list[i];
    put(name, p.caption); put(sum.firstChild, p.when); put(sum.lastChild, `${i + 1} of ${list.length}`);
    img.src = p.url; img.alt = `${p.caption}, ${p.when.toLowerCase()}`;
  };
  const d = h("dialog.whole.large", { "aria-labelledby": "large-name", onclose: () => d.remove(), onkeydown: (e) => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (step) { e.preventDefault(); go(step); } } },
    h("div.whole-head", null, h("div", null, name, sum), h("div.turn", null,
      list.length > 1 && h("button.btn.ghost", { type: "button", onclick: () => go(-1) }, "Previous"), list.length > 1 && h("button.btn.ghost", { type: "button", onclick: () => go(1) }, "Next"),
      h("button.btn.ghost", { type: "button", onclick: () => d.close() }, "Close"))),
    h("div.canvas", null, img));
  go(0); document.body.append(d); d.showModal();
}
