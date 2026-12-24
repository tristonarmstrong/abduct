// bun test web2/dev
import { describe, expect, test } from "bun:test";
import { Hum, HUM_HOLD, HUM_FADE } from "../mix.js";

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
