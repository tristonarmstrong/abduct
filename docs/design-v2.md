# Abduct UI v2: Klectr alien

`web2/` is a second UI for the same backend. The API, the events and the rules in `design.md` do not change. `web/` (v1) stays as it is. `ABDUCT_WEB` selects the folder.

## Idea

The alien runs the app. The user gives a link, and the UFO takes it. The page reacts to every move of the pointer, but the user still has nothing to operate. Hyperinteractive means: everything responds, almost nothing is a control. Real controls must look different from things that only react.

## Cast

- **Alien.** Made from `assets/mascot-source.png`, cut into layers (antennae, head, eyes, body, hand, laptop). His eyes follow the pointer. He blinks and breathes. His state shows the state of the app: idle (looks around, slow blink), work (looks at the laptop, hand types, light from the screen, one key move for each real tool event), needs you (looks at the user, antenna tips glow and pulse), done (bounce), failed (antennae hang), asleep after some minutes with no work (eyes closed). He reacts to the pointer and to a click on him.
- **UFO.** Cut from the same picture; the hidden right side is a mirror of the left side. It is the drop target and the transport. Idle: it hovers near the alien and drifts. Drag over the window: it flies to the pointer and opens a tractor beam. Drop or paste: the link becomes an object, rises in the beam, and the UFO carries it to the line. Bad link: the beam lets it fall. PR ready: the UFO delivers it.
- **Goo.** Glowing green alien goo. The goo of a code review is blue (`--review` in `style.css`, the one place for this color). Violet (needs you) and red (failed) are the same for all jobs. Each job is a pod with goo. The level of the goo shows the stage, and the goo moves with real events.
- **Dust.** Stars and spores in the background. The pointer pushes them; the beam pulls them.

## The choice

A link to a pull request can mean two things. The UFO holds the link in its beam above the floor, and two empty glass pods rise: "Review it" and "Work on it". Everything else steps back. The client knows a pull request from its address, and it also asks when the server answers with `choose: true`. An issue is always work, with no question.

- The user drags the link into a pod, clicks a pod, or presses R or W. The arrow keys go from pod to pod. Escape or "Never mind" lets the link fall.
- A pod gets a little goo while the link, the pointer or the keyboard focus is on it: blue for a review, green for work.
- Then the UFO puts the link into the pod. That pod flies to its place in the line and is the pod of the job.
- A second pull request takes the place of the first one. An issue ends the choice.
- An open card waits during the choice.
- The pods are real buttons in one group. The page speaks the question. The focus goes to "Review it", and it comes back after the choice.
- After 4 seconds the beam is silent, and the scene needs few frames while it waits.

`choice.js` has the buttons, the keys and the drag. `stage.js` and `ufo.js` move the link and the pods.

## Code review

`design-code-review.md` is the contract. On the home page the pod says "Reviews it", then the verdict.

- **The lab** has five pods (Read, Set up, Check, Review, Report) and no ways back. At level 1 there is only the number of findings. After the end, the large sentence is the verdict, and "Read the review" opens Report.
- **The card.** The verdict is the title. The findings stand in the groups Hard blockers, Soft blockers and Nice-to-have. A finding is one line with a checkbox. A click shows the text and the fix, and one more click shows the proof. The list scrolls, and the buttons stay. "Post the review" says how many findings are on. With no finding on, "Fix these" is not possible. The number keys work also when a checkbox has the focus, and Enter on a checkbox does nothing.
- **The details.** Review shows the findings above its steps as they come. Report shows the complete review, read-only.
- **"Fix these"** changes the job to work. The lab gets seven pods and counts only the new visits. The old review stays in the log.
- **Sound.** A new finding is one `blub`. The verdict is one `chirp`.

`review.js` draws the findings for the card and for the details.

## Job page

The page of a job is a lab. It has three levels, and the technical details are never the first thing.

1. **The lab** (`#job`). Seven glass pods (Read, Set up, Work, Check, Review, Ship, Watch) stand on the floor, and glass tubes join them. The goo is the job. The pod of the present stage is large, its goo bubbles, and the UFO parks above it. Finished pods keep a little green goo. When the stage changes, the goo goes through the tube. Tubes below the floor go from Check, Review and Watch back to Work, and the goo in them is red. Each pod has a name, its time, and its round. The words: one large sentence (`job.now`), "Stage 3 of 7: Work" with round, time, cost and model, and 3 actions at most. An action is the title of a tool or the result of a check, never a command, an output, or a thought. The controls are the pull request, the `+` and `−` button, Stop, and one quiet link to the log.
2. **One stage** (`#job/work`), or the log (`#job/log`). A click on a pod opens it. The lab goes to the left side and stands there from top to bottom. The steps are grouped by round, one line for each step, and the newest round is open. A click on a line shows the command and its output, the change of an edit, the output of a check, or the words of the model. New steps come at the end, and nothing moves by itself. "Newest" follows the end until the user scrolls up. Escape and "Back to the lab" go back.
   The details of Ship show the screenshots: one row for each view with Before and After side by side. A click shows a picture on the full page, and the arrow keys go through all pictures. At level 1 there is only the quiet link "Show the screenshots".
3. **All code changes.** The `+` and `−` button shows each file with its counts and line numbers, and a list of the files.

| State | Pod of the stage | UFO and alien |
|---|---|---|
| queued | no goo in the lab | the UFO waits in the sky |
| working | large, green, bubbles | the UFO parks above it, the alien types |
| waiting | violet; the lab is small below the card | the alien asks |
| watching | large, green, calm | stronger blue light |
| CI failed, waits in the line | dim red | the UFO waits |
| done | all pods green and the same size | the UFO holds the pull request in its beam |
| failed | large, red, with the reason in words | the antennae hang |
| stopped | dim | the UFO waits |

A stage that did not run says "skipped". A stage that found a problem says "sent it back".

On a narrow window the lab stands at level 1 too, and at level 2 only the button "Back to the lab" stays. On a low window the actions go beside the numbers.

The past does not move and makes no sound: a page that opens, or connects again, jumps to the present state. With reduced motion the goo does not travel.

The header gets a background while the page is not at its top.

Files: `stages.js` makes the state of each stage from the events (no page, tests in `dev/stages.test.js`, run `bun test web2/dev`), `log.js` makes steps from the events, `rows.js` draws the steps, `shots.js` draws the screenshots, `job.js` is the page, and `stage.js` paints pods and tubes in its one loop.

## Look

Tokens from klectr.dev: ink `#0d0d13` `#13131b` `#1a1a24`; lines `rgba(232,228,218,.09)` and `.16`; paper `#ece8df`, muted `#a8a59d`, faint `#8b8982`; alien green `#86e3a6`; violet `#cba6f7` as the second light; UFO blue for the beam, taken from the picture. IBM Plex Sans SemiBold for headings, IBM Plex Mono for code, 14px panel radius, 10px buttons, cream primary button. Red only for failure. See `klectr-design.md`.

## Wasm module: `web2/klectr.wasm`

Built from `wasm2/` in Blood. No imports. Positions are in a space where the height is 1 and the width is `aspect`; y goes down. Exports `memory` and:

- `sfx_render(kind: u32, variant: u32) -> u32`, `sfx_ptr() -> u32`: same as v1 (interleaved stereo f32, 48 kHz). Kinds:
  0 `tick` hover, 1 `take` beam accepts the link, 2 `pop` tool starts, 3 `pass` stage passes, 4 `call` card opens, 5 `done` PR opens, 6 `fail`, 7 `press`, 8 `chirp` alien reacts (short voice-like sound, 8 clearly different variants), 9 `whoosh` UFO flies, 10 `blub` goo moves, 11 `sleep` soft breath, 12 `beam` tractor beam (a seamless loop, about 2 s), 13 `hum` UFO hover (a seamless loop, about 4 s, very quiet).
- `goo_init(slot: u32, seed: u32)`, slot 0..15.
- `goo_step(slot: u32, dt_ms: f32, px: f32, py: f32, pull: f32, level: f32, heat: f32)`: space 0..1 in both directions. `heat` 0..1 is how strongly it bubbles.
- `goo_poke(slot: u32, x: f32, y: f32, force: f32)`
- `goo_ptr(slot: u32) -> u32`, `goo_count() -> u32`: `count` balls, each 4 x f32: x, y, radius, glow 0..1. The UI draws them as metaballs in WebGL.
- `dust_init(n: u32, aspect: f32, seed: u32)`, n 4000 maximum.
- `dust_step(dt_ms: f32, px: f32, py: f32, pvx: f32, pvy: f32, bx: f32, by: f32, beam: f32)`: `p` pointer, `pv` its speed per second, `b` the mouth of the UFO beam, `beam` 0..1 its strength.
- `dust_burst(x: f32, y: f32, count: u32, force: f32)`: takes far dust and throws it from a point.
- `dust_ptr() -> u32`: `n` x 4 x f32: x, y, depth 0..1, glow 0..1.
