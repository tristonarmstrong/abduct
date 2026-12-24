// bun test web2/dev
import { describe, expect, test } from "bun:test";
import { Hum, Mixer, pitchOf, NAMES, GAIN, GAP, HUM_HOLD, HUM_FADE } from "../mix.js";

const OVER = HUM_HOLD + HUM_FADE;
describe("the constant sounds of the UFO", () => {
  test("start when the UFO wakes and hold for a while", () => {
    const hum = new Hum();
    expect(hum.level(true, 10)).toBe(0);
    expect(hum.level(false, 10)).toBe(1);
    expect(hum.level(false, 10 + HUM_HOLD)).toBe(1);
  });
  test("fade out after the hold and do not come back while it is awake", () => {
    const hum = new Hum();
    hum.level(false, 0);
    expect(hum.level(false, HUM_HOLD + HUM_FADE / 2)).toBeCloseTo(.5);
    expect(hum.level(false, OVER)).toBe(0);
    expect(hum.level(false, 1e9)).toBe(0);
  });
  test("are fresh again after the UFO sleeps", () => {
    const hum = new Hum();
    hum.level(false, 0);
    expect(hum.level(false, OVER + 1)).toBe(0);
    expect(hum.level(true, OVER + 2)).toBe(0);
    expect(hum.level(false, OVER + 3)).toBe(1);
  });
  test("a short pause of the user makes the hum silent, but not fresh", () => {
    const hum = new Hum();
    expect(hum.loops(0, true, false, false, 0).hum).toBe(1);
    expect(hum.loops(0, false, false, false, 1).hum).toBe(0);
    expect(hum.loops(0, true, false, false, OVER + 1).hum).toBe(0);
  });
  test("the soft light fades out, and the beam that takes a link does not", () => {
    const hum = new Hum();
    expect(hum.loops(.2, true, false, true, 0).beam).toBe(.2);
    expect(hum.loops(.2, true, false, true, OVER).beam).toBe(0);
    expect(hum.loops(1, true, false, false, OVER + 1).beam).toBe(1);
  });
});

describe("the ends of a job", () => {
  const no = (name) => NAMES.indexOf(name);
  test("each cue has a level and a gap", () => { expect(GAIN.length).toBe(NAMES.length); expect(GAP.length).toBe(NAMES.length); });
  test("the voice of the alien follows the pod", () => {
    for (const [pod, voice, ms] of [["hatch", "done", 480], ["hatch", "pass", 500], ["break", "fail", 780]]) { const m = new Mixer(() => .5); expect(m.ask(no(pod), 1000)).not.toBe(null); expect(m.ask(no(voice), 1000 + ms)).not.toBe(null); }
  });
  test("small sounds wait while the glass breaks", () => { const m = new Mixer(() => .5); m.ask(no("break"), 1000); expect(m.ask(no("blub"), 1400)).toBe(null); });
});

describe("no sound comes two times in the same form", () => {
  const cues = NAMES.map((name, kind) => ({ name, kind })).filter((c) => c.name !== "beam" && c.name !== "hum");
  test("a play has a different variant and a clearly different pitch than the one before", () => {
    for (const { kind } of cues) { const m = new Mixer(); let was = null; for (let i = 0; i < 300; i++) { const p = m.vary(kind), pitch = pitchOf(kind, p.variant) * p.rate; if (was) { expect(p.variant).not.toBe(was.variant); expect(Math.abs(pitch / was.pitch - 1)).toBeGreaterThan(.029); } was = { ...p, pitch }; } }
  });
  test("the pitch stays near the root sound", () => {
    for (const { kind } of cues) { const m = new Mixer(); for (let i = 0; i < 300; i++) { const p = m.vary(kind), pitch = pitchOf(kind, p.variant) * p.rate; expect(pitch).toBeGreaterThan(.74); expect(pitch).toBeLessThan(1.32); } }
  });
  test("a voice that the page asks for stays that voice", () => { const m = new Mixer(); for (let i = 0; i < 50; i++) expect(m.vary(NAMES.indexOf("chirp"), 12).variant % 8).toBe(4); });
});
