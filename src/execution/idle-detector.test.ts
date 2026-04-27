import { describe, it, expect, vi, afterEach } from "vitest";
import { IdleDetector, IDLE_PATTERNS } from "./idle-detector.js";
import { DeferredTestEntrySchema } from "../state/schema.js";

describe("IdleDetector", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("Test 1: fires onIdle callback after timeoutMs with no onOutput calls", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const detector = new IdleDetector(1000, onIdle);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    detector.dispose();
  });

  it("Test 2: resets timer on each onOutput call -- advancing less than timeout after last output does NOT fire", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const detector = new IdleDetector(1000, onIdle);
    vi.advanceTimersByTime(800);
    detector.onOutput("some output");
    vi.advanceTimersByTime(800);
    expect(onIdle).not.toHaveBeenCalled();
    detector.dispose();
  });

  it("Test 3: fires immediately when text matches a trigger pattern", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const detector = new IdleDetector(5000, onIdle);
    detector.onOutput("please verify this works");
    expect(onIdle).toHaveBeenCalledTimes(1);
    detector.dispose();
  });

  it("Test 4: dispose() prevents callback from firing even after timeout elapses", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const detector = new IdleDetector(1000, onIdle);
    detector.dispose();
    vi.advanceTimersByTime(2000);
    expect(onIdle).not.toHaveBeenCalled();
  });

  it("Test 5: does NOT fire on non-matching text within timeout window", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const detector = new IdleDetector(1000, onIdle);
    detector.onOutput("normal log output");
    detector.onOutput("running tests...");
    expect(onIdle).not.toHaveBeenCalled();
    detector.dispose();
  });
});

describe("DeferredTestEntrySchema", () => {
  it("Test 6a: validates correct entries", () => {
    const valid = {
      phase: "Phase 1",
      instruction: "test this feature",
      timestamp: "2026-01-01T00:00:00Z",
      gsdContext: "EXEC-01",
    };
    const result = DeferredTestEntrySchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("Test 6b: rejects entries missing required fields", () => {
    const missing = {
      phase: "Phase 1",
      instruction: "test this feature",
      // timestamp and gsdContext missing
    };
    const result = DeferredTestEntrySchema.safeParse(missing);
    expect(result.success).toBe(false);
  });
});
