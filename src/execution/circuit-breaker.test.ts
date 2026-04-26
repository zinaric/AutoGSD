import { describe, it, expect } from "vitest";
import { ConsecutiveCallGuard } from "./circuit-breaker.js";
import { PhaseAbortedError } from "./errors.js";

describe("ConsecutiveCallGuard", () => {
  it("allows N-1 identical calls without throwing", () => {
    const guard = new ConsecutiveCallGuard(5);
    expect(() => {
      for (let i = 0; i < 4; i++) guard.check("same");
    }).not.toThrow();
  });

  it("throws PhaseAbortedError on the Nth identical call", () => {
    const guard = new ConsecutiveCallGuard(5);
    for (let i = 0; i < 4; i++) guard.check("same");
    expect(() => guard.check("same")).toThrow(PhaseAbortedError);
  });

  it("resets count when a different prompt is seen", () => {
    const guard = new ConsecutiveCallGuard(5);
    for (let i = 0; i < 4; i++) guard.check("a");
    guard.check("b");
    expect(() => {
      for (let i = 0; i < 4; i++) guard.check("a");
    }).not.toThrow();
  });

  it("reset() clears state", () => {
    const guard = new ConsecutiveCallGuard(5);
    for (let i = 0; i < 4; i++) guard.check("same");
    guard.reset();
    expect(() => {
      for (let i = 0; i < 4; i++) guard.check("same");
    }).not.toThrow();
  });

  it("respects configurable max", () => {
    const guard = new ConsecutiveCallGuard(2);
    guard.check("same");
    expect(() => guard.check("same")).toThrow(PhaseAbortedError);
  });

  it("thrown error has name PhaseAbortedError and message containing Circuit breaker", () => {
    const guard = new ConsecutiveCallGuard(2);
    guard.check("same");
    expect(() => guard.check("same")).toThrow(/Circuit breaker/);
    try {
      guard.reset();
      guard.check("same");
      guard.check("same");
    } catch (err) {
      expect(err).toBeInstanceOf(PhaseAbortedError);
      expect((err as PhaseAbortedError).name).toBe("PhaseAbortedError");
    }
  });
});
