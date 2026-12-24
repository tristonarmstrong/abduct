# Abduct UI v2: Klectr alien

`web2/` is a second UI for the same backend. The API, the events and the rules in `design.md` do not change. `web/` (v1) stays as it is. `ABDUCT_WEB` selects the folder.

## Idea

The alien runs the app. The user gives a link, and the UFO takes it. The page reacts to every move of the pointer, but the user still has nothing to operate. Hyperinteractive means: everything responds, almost nothing is a control. Real controls must look different from things that only react.

## Cast

- **Alien.** Made from `assets/mascot-source.png`, cut into layers (antennae, head, eyes, body, hand, laptop). His eyes follow the pointer. He blinks and breathes. His state shows the state of the app: idle (looks around, slow blink), work (looks at the laptop, hand types, light from the screen, one key move for each real tool event), needs you (looks at the user, antenna tips glow and pulse), done (bounce), failed (antennae hang), asleep after some minutes with no work (eyes closed). He reacts to the pointer and to a click on him.
- **UFO.** Cut from the same picture; the hidden right side is a mirror of the left side. It is the drop target and the transport. Idle: it hovers near the alien and drifts. Drag over the window: it flies to the pointer and opens a tractor beam. Drop or paste: the link becomes an object, rises in the beam, and the UFO carries it to the line. Bad link: the beam lets it fall. PR ready: the UFO delivers it. The card of a PR shows what GitHub says: green is open, purple is merged, grey is closed. Never show a merge that did not happen.
- **Goo.** Glowing alien goo, one pod for each job. The goo is a creature, and its life is the story of the job: see "The story of the goo". The level of the goo shows the stage, and the goo moves with real events.
- **Dust.** Stars and spores in the background. The pointer pushes them; the beam pulls them.

## The story of the goo

A job is a small creature that grows in its pod. The status is never a badge on the glass, and the creature has no face: its size, its color, its antennae and its glass tell the story.

| Job | Goo | Antennae | Glass |
|---|---|---|---|
| queued | small, dim | none | closed |
| working | green, bubbles, larger with each stage | grow from the work stage on | closed |
| needs you | violet, pulses | stretch up, the tips glow | closed |
| watching | blue, large, in the light of the UFO | long | closed |
| done | stands out of the glass | complete | open: it hatched |
| failed | red, low, a part ran out on the floor | hang | broken, with pieces on the floor |
| stopped | pale blue | hang | frost |

In the lab only the pod of the present stage has antennae. `storyOf` and `grownOf` in `stages.js` say what a state means, `creature` in `stage.js` finds the head in the goo, and `gl.js` and `flat.js` paint it. The mock scenes `story`, `ends`, `grow` and `change` show all of it. `merged`, `closed`, `comment` and `shelf` show what can happen to the pull request later.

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
| watching | large, blue | stronger blue light |
| CI failed, waits in the line | dim red | the UFO waits |
| new comment, waits in the line | dim green | the UFO waits |
| done | all pods green and the same size | the UFO holds the pull request in its beam |
| failed | broken glass, red goo that ran out, with the reason in words | the antennae hang |
| stopped | frozen: frost on the glass, pale goo | the UFO waits |

A stage that did not run says "skipped". A stage that found a problem says "sent it back".

On a narrow window the lab stands at level 1 too, and at level 2 only the button "Back to the lab" stays. On a low window the actions go beside the numbers.

A job that is done can start again: a comment asks for a change, and the goo goes from Watch back to Work. When a person merges the pull request, the card turns purple and there is a small party.

The past does not move and makes no sound: a page that opens, or connects again, jumps to the present state. With reduced motion the goo does not travel.

The hum of the UFO, and the sound of its soft light over a pod or a result, fade in when it wakes, hold for a few seconds, and then fade out. They are not a constant drone. They come back only after the UFO sleeps, not after each short pause of the user. The beam that takes a link always sounds.

Files: `stages.js` makes the state of each stage from the events (no page, tests in `dev/stages.test.js`, run `bun test web2/dev`), `log.js` makes steps from the events, `rows.js` draws the steps, `shots.js` draws the screenshots, `job.js` is the page, and `stage.js` paints pods and tubes in its one loop.

## Look

Tokens from klectr.dev: ink `#0d0d13` `#13131b` `#1a1a24`; lines `rgba(232,228,218,.09)` and `.16`; paper `#ece8df`, muted `#a8a59d`, faint `#8b8982`; alien green `#86e3a6`; violet `#cba6f7` as the second light; UFO blue for the beam, taken from the picture. IBM Plex Sans SemiBold for headings, IBM Plex Mono for code, 14px panel radius, 10px buttons, cream primary button. Red only for failure. See `klectr-design.md`.

## Wasm module: `web2/klectr.wasm`

Built from `wasm2/` in Blood. No imports. Positions are in a space where the height is 1 and the width is `aspect`; y goes down. Exports `memory` and:

- `sfx_render(kind: u32, variant: u32) -> u32`, `sfx_ptr() -> u32`: same as v1 (interleaved stereo f32, 48 kHz). Kinds:
  0 `tick` hover, 1 `take` beam accepts the link, 2 `pop` tool starts, 3 `pass` stage passes, 4 `call` card opens, 5 `done` PR opens, 6 `fail`, 7 `press`, 8 `chirp` alien reacts (short voice-like sound, 8 clearly different variants), 9 `whoosh` UFO flies, 10 `blub` goo moves, 11 `sleep` soft breath, 12 `beam` tractor beam (a seamless loop, about 2 s), 13 `hum` UFO hover (a seamless loop, about 4 s, very quiet), 14 `hatch` a job is done and the glass opens, 15 `break` a job failed and the glass breaks, 16 `freeze` a job stopped. Hatch and break come first, then `done` or `fail` follows. A stage that fails has only `fail`, so the user hears if the job is over.
  No sound comes two times in the same form. `variant` gives each layer of a cue its own timing, length and color, and `Mixer.vary` in `mix.js` gives each play its own pitch and brightness, always clearly away from the play before. Melodies move less than small sounds. The two loops do not change.
- `goo_init(slot: u32, seed: u32)`, slot 0..15.
- `goo_step(slot: u32, dt_ms: f32, px: f32, py: f32, pull: f32, level: f32, heat: f32)`: space 0..1 in both directions. `heat` 0..1 is how strongly it bubbles.
- `goo_poke(slot: u32, x: f32, y: f32, force: f32)`
- `goo_ptr(slot: u32) -> u32`, `goo_count() -> u32`: `count` balls, each 4 x f32: x, y, radius, glow 0..1. The UI draws them as metaballs in WebGL.
- `dust_init(n: u32, aspect: f32, seed: u32)`, n 4000 maximum.
- `dust_step(dt_ms: f32, px: f32, py: f32, pvx: f32, pvy: f32, bx: f32, by: f32, beam: f32)`: `p` pointer, `pv` its speed per second, `b` the mouth of the UFO beam, `beam` 0..1 its strength.
- `dust_burst(x: f32, y: f32, count: u32, force: f32)`: takes far dust and throws it from a point.
- `dust_ptr() -> u32`: `n` x 4 x f32: x, y, depth 0..1, glow 0..1.
