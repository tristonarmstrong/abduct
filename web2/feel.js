// The page answers the pointer: light on the edge of a panel, and buttons that lean to it. Nothing here is a control.
import { calmMotion } from "./dom.js";
import { play, TICK } from "./sfx.js";

let x = 0, y = 0, due = 0, panel = null, pulled = [];
function step() {
  due = 0;
  const el = document.elementFromPoint(x, y), p = el && el.closest(".panel, .pod");
  if (panel && panel !== p) panel.style.removeProperty("--lit");
  if ((panel = p)) { const r = p.getBoundingClientRect(); p.style.setProperty("--mx", x - r.left + "px"); p.style.setProperty("--my", y - r.top + "px"); p.style.setProperty("--lit", "1"); }
  if (calmMotion.matches) return;
  const now = [];
  for (const b of document.querySelectorAll(".btn, .option")) {
    if (!b.offsetParent && getComputedStyle(b).position !== "fixed") continue;
    const r = b.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2), reach = 26;
    if (Math.abs(dx) < r.width / 2 + reach && Math.abs(dy) < r.height / 2 + reach) { b.style.translate = `${(dx / (r.width / 2 + reach) * 4).toFixed(1)}px ${(dy / (r.height / 2 + reach) * 3).toFixed(1)}px`; now.push(b); }
  }
  for (const b of pulled) if (!now.includes(b)) b.style.translate = "";
  pulled = now;
}
addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; x = e.clientX; y = e.clientY; if (!due) due = requestAnimationFrame(step); }, { passive: true });
addEventListener("pointerover", (e) => { if (e.target instanceof Element && e.target.closest("button") && !e.target.closest("button").contains(e.relatedTarget)) play(TICK, { x: e.clientX, loud: .8 }); }, { passive: true });
