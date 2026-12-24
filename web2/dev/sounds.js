// The sound board. The user plays each cue, marks it, and copies the notes. Only the mock serves this page.
import { h, put, $ } from "../dom.js";
import { play, preview, previewAny, POP, BLUB, PASS, TAKE, CHIRP } from "../sfx.js";

const CUES = [
  ["call", 4, "A question opens. He needs you."], ["done", 5, "The pull request is ready."], ["hatch", 14, "A job is done: the glass opens. The done sound follows."], ["break", 15, "A job failed: the glass breaks. The fail sound follows."], ["freeze", 16, "A job stopped: ice grows over the glass."], ["take", 1, "The UFO takes your link."], ["pass", 3, "A stage passes, or the pull request opens."], ["fail", 6, "A stage or a job fails, or a link is bad."],
  ["chirp", 8, "He says something: you touch him, or he laughs.", ["curious", "happy", "surprised", "grumpy", "giggle", "hum", "question", "yawn"]], ["whoosh", 9, "The UFO flies far."], ["press", 7, "You press a button."], ["pop", 2, "The agent starts a tool."], ["blub", 10, "The goo moves."], ["tick", 0, "The pointer comes to a button."], ["sleep", 11, "He sleeps and breathes."],
  ["beam", 12, "The tractor beam, a loop."], ["hum", 13, "The UFO hovers, a loop. It fades in, then out. You almost do not hear it."],
];
const MARKS = ["good", "too loud", "annoying"], KEY = "abduct-sounds";
let marks = {}; try { marks = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const drawn = [], isLoop = (kind) => kind === 12 || kind === 13;

for (const [name, kind, when, voices] of CUES) {
  const cue = { name, kind, at: 0 }, loop = isLoop(kind), count = loop ? 1 : 8;
  cue.plays = Array.from({ length: count }, (_, i) => h("button.play", { type: "button", title: voices ? voices[i] : `${name} ${i + 1}`, "aria-label": `Play ${name} ${i + 1}${voices ? ", " + voices[i] : ""}`, onclick: () => hear(cue, i) }, loop ? "play" : voices ? voices[i] : String(i + 1), h("i")));
  if (!loop) cue.any = h("button.play", { type: "button", title: "Each time a little different, as in Abduct", "aria-label": `Play ${name} as in Abduct`, onclick: async () => run(cue.any, await previewAny(kind)) }, "mix", h("i"));
  cue.marks = MARKS.map((m) => h("button.mark", { type: "button", "data-m": m, onclick: () => mark(cue, m) }, m));
  $("board").append(h("div.cue", null, h("div", null, h("h2", null, name), h("p", null, when)), h("div.plays", null, cue.any || [], cue.plays), h("div.marks", { role: "group", "aria-label": `What do you think of ${name}` }, cue.marks)));
  drawn.push(cue);
}

const id = (cue) => `${cue.name} ${cue.at + 1}`;
async function hear(cue, i) {
  cue.at = i; draw();
  const s = await preview(cue.kind, i);
  run(cue.plays[i], s);
}
function run(button, s) {
  button.lastElementChild.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: Math.max(150, s * 1000) });
}
function mark(cue, m) {
  if (marks[id(cue)] === m) delete marks[id(cue)]; else marks[id(cue)] = m;
  try { localStorage.setItem(KEY, JSON.stringify(marks)); } catch {}
  draw();
}
function draw() {
  for (const c of drawn) {
    c.plays.forEach((b, i) => { const m = marks[`${c.name} ${i + 1}`]; b.setAttribute("aria-pressed", String(i === c.at)); m ? (b.dataset.mark = m) : delete b.dataset.mark; });
    for (const b of c.marks) b.setAttribute("aria-pressed", String(marks[id(c)] === b.dataset.m));
  }
  const lines = MARKS.slice().reverse().map((m) => { const all = drawn.flatMap((c) => c.plays.map((_, i) => `${c.name} ${i + 1}`)).filter((k) => marks[k] === m).map((k) => { const v = CUES.find((c) => c[0] === k.split(" ")[0]), n = +k.split(" ")[1]; return v[3] ? `${k} (${v[3][n - 1]})` : isLoop(v[1]) ? v[0] : k; }); return all.length ? `${m}: ${all.join(", ")}` : ""; }).filter(Boolean);
  $("text").value = lines.length ? `Abduct sounds\n${lines.join("\n")}\nnot marked: ${drawn.reduce((n, c) => n + c.plays.length, 0) - Object.keys(marks).length}` : "No marks yet.";
}
$("copy").onclick = async () => { const t = $("text"); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand("copy"); } put($("copy"), "Copied"); setTimeout(() => put($("copy"), "Copy the notes"), 1600); };
$("clear").onclick = () => { marks = {}; try { localStorage.removeItem(KEY); } catch {} draw(); };

// A minute of real work, through the real mixer.
let timers = [];
const HINT = $("said").textContent;
$("minute").onclick = async () => {
  if (timers.length) { timers.forEach(clearTimeout); timers = []; put($("minute"), "Play a busy minute"); put($("said"), HINT); return; }
  await preview(TAKE, 0); put($("minute"), "Stop");
  const at = (s, kind, o) => timers.push(setTimeout(() => play(kind, o), s * 1000));
  for (let t = 3; t < 56;) { for (let n = 1 + Math.random() * 6; n > 0; n--) { at(t, POP); if (Math.random() < .22) at(t + .2, BLUB, { loud: .5 }); t += .3 - Math.log(1 - Math.random()) * 1.6; } t -= Math.log(1 - Math.random()) * 5; }
  at(4, PASS); at(30, PASS); at(57, PASS); at(58, CHIRP, { variant: 1 });
  for (let s = 0; s <= 60; s++) timers.push(setTimeout(() => { if (s === 60) { timers = []; put($("minute"), "Play a busy minute"); put($("said"), HINT); } else put($("said"), `${60 - s} s left`); }, s * 1000));
};
draw();
