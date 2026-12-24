// bun test web2/dev
import { describe, expect, test } from "bun:test";
import { Hum, HUM_HOLD, HUM_FADE } from "../mix.js";

describe("the hum of the UFO", () => {
  test("starts fresh when the UFO wakes and holds for a while", () => {
    const hum = new Hum();
    expect(hum.level(false, 10)).toBe(0);
    expect(hum.level(true, 10)).toBe(1);
    expect(hum.level(true, 10 + HUM_HOLD)).toBe(1);
  });
  test("fades out after the hold and does not come back while it is still awake", () => {
    const hum = new Hum();
    hum.level(true, 0);
    expect(hum.level(true, HUM_HOLD + HUM_FADE / 2)).toBeCloseTo(.5);
    expect(hum.level(true, HUM_HOLD + HUM_FADE)).toBe(0);
    expect(hum.level(true, HUM_HOLD + HUM_FADE + 600)).toBe(0);
  });
  test("is fresh again after the UFO sleeps or the user leaves", () => {
    const hum = new Hum();
    hum.level(true, 0);
    expect(hum.level(true, HUM_HOLD + HUM_FADE + 1)).toBe(0);
    expect(hum.level(false, HUM_HOLD + HUM_FADE + 2)).toBe(0);
    expect(hum.level(true, HUM_HOLD + HUM_FADE + 3)).toBe(1);
  });
  test("never sets a gain below zero", () => {
    const hum = new Hum();
    hum.level(true, 0);
    expect(hum.level(true, 1e9)).toBe(0);
  });
});
