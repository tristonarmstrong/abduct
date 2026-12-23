# Factory UI v2: Klectr alien

`web2/` is a second UI for the same backend. The API, the events and the rules in `design.md` do not change. `web/` (v1) stays as it is. `FACTORY_WEB` selects the folder.

## Idea

The alien runs the factory. The user gives a link, and the UFO takes it. The page reacts to every move of the pointer, but the user still has nothing to operate. Hyperinteractive means: everything responds, almost nothing is a control. Real controls must look different from things that only react.

## Cast

- **Alien.** Made from `assets/mascot-source.png`, cut into layers (antennae, head, eyes, body, hand, laptop). His eyes follow the pointer. He blinks and breathes. His state shows the factory state: idle (looks around, slow blink), work (looks at the laptop, hand types, light from the screen, one key move for each real tool event), needs you (looks at the user, antenna tips glow and pulse), done (bounce), failed (antennae hang), asleep after some minutes with no work (eyes closed). He reacts to the pointer and to a click on him.
- **UFO.** Cut from the same picture; the hidden right side is a mirror of the left side. It is the drop target and the transport. Idle: it hovers near the alien and drifts. Drag over the window: it flies to the pointer and opens a tractor beam. Drop or paste: the link becomes an object, rises in the beam, and the UFO carries it to the line. Bad link: the beam lets it fall. PR ready: the UFO delivers it.
- **Goo.** Glowing green alien goo. Each job is a pod with goo. The level of the goo shows the stage, and the goo moves with real events.
- **Dust.** Stars and spores in the background. The pointer pushes them; the beam pulls them.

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
