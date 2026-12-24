// bun test web2/dev
import { describe, expect, test } from "bun:test";
import { STAGE_SEAL, sealOf, sealOfStage } from "../stages.js";

describe("the status seals", () => {
  test("each state of a job has its own mark", () => {
    const marks = ["queued", "working", "watching", "waiting", "done", "failed", "stopped"].map(sealOf);
    expect(marks).toEqual(["queue", "live", "orbit", "ask", "check", "cross", "stop"]);
    expect(new Set(marks).size).toBe(marks.length);
  });
  test("every state that ends a job has a mark", () => {
    for (const s of ["done", "failed", "stopped"]) expect(typeof sealOf(s)).toBe("string");
  });
  test("the lab marks the stage of the present or last state", () => {
    expect(STAGE_SEAL).toEqual({ again: "queue", now: "live", watch: "orbit", ask: "ask", bad: "cross", cut: "stop" });
    expect(["past", "back", "later", "skip", "done", "other"].map(sealOfStage)).toEqual([null, null, null, null, null, null]);
  });
  test("a state that is not known has no mark", () => {
    expect(sealOf("other")).toBe(null); expect(sealOf(null)).toBe(null);
    expect(sealOfStage("other")).toBe(null); expect(sealOfStage(null)).toBe(null);
  });
});
