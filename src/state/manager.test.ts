import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { StateManager } from "./manager.js";
import { readFile, rm, stat } from "fs/promises";
import path from "path";

const TEST_DIR = ".autogsd-test-" + Date.now();

describe("StateManager", () => {
  let mgr: StateManager;

  beforeEach(() => {
    mgr = new StateManager(TEST_DIR);
  });

  afterEach(async () => {
    await rm(TEST_DIR, { recursive: true, force: true });
  });

  // STATE-04: unique run ID
  it("createRun generates unique run ID with timestamp", async () => {
    const state = await mgr.createRun("/project", [{ number: 1, name: "Foundation" }]);
    expect(state.runId).toMatch(/^run-\d+$/);
  });

  // STATE-01: state persists to JSON
  it("writeState creates a JSON file in runs directory", async () => {
    const state = await mgr.createRun("/project", [{ number: 1, name: "Foundation" }]);
    const file = path.join(TEST_DIR, "runs", `${state.runId}.json`);
    const content = JSON.parse(await readFile(file, "utf-8"));
    expect(content.runId).toBe(state.runId);
    expect(content.projectPath).toBe("/project");
    expect(content.phases).toHaveLength(1);
  });

  // STATE-03: atomic write (tmp file does not remain)
  it("writeState uses atomic tmp-then-rename (no .tmp left behind)", async () => {
    const state = await mgr.createRun("/project", [{ number: 1, name: "Foundation" }]);
    const tmpFile = path.join(TEST_DIR, "runs", `${state.runId}.json.tmp`);
    await expect(stat(tmpFile)).rejects.toThrow();
  });

  // STATE-02: resume from next incomplete phase
  it("findNextIncompletePhase returns first non-complete index", () => {
    const state = {
      runId: "run-1", projectPath: "/p", createdAt: "", updatedAt: "",
      phases: [
        { number: 1, name: "A", status: "complete" as const },
        { number: 2, name: "B", status: "pending" as const },
        { number: 3, name: "C", status: "pending" as const },
      ],
      deferredTests: [],
    };
    expect(mgr.findNextIncompletePhase(state)).toBe(1);
  });

  it("findNextIncompletePhase returns null when all complete", () => {
    const state = {
      runId: "run-1", projectPath: "/p", createdAt: "", updatedAt: "",
      phases: [
        { number: 1, name: "A", status: "complete" as const },
      ],
      deferredTests: [],
    };
    expect(mgr.findNextIncompletePhase(state)).toBeNull();
  });

  // STATE-02: readState on partial run
  it("readState returns valid RunState with mixed statuses", async () => {
    const state = await mgr.createRun("/project", [
      { number: 1, name: "A" },
      { number: 2, name: "B" },
    ]);
    state.phases[0]!.status = "complete";
    state.phases[0]!.completedAt = new Date().toISOString();
    await mgr.writeState(state);
    const loaded = await mgr.readState(state.runId);
    expect(loaded.phases[0]!.status).toBe("complete");
    expect(loaded.phases[1]!.status).toBe("pending");
  });

  // Corrupt state
  it("readState throws on corrupt JSON", async () => {
    const { writeFile: wf, mkdir: mk } = await import("fs/promises");
    const dir = path.join(TEST_DIR, "runs");
    await mk(dir, { recursive: true });
    await wf(path.join(dir, "run-bad.json"), '{"invalid": true}', "utf-8");
    await expect(mgr.readState("run-bad")).rejects.toThrow(/corrupt|schema violation/i);
  });

  // STATE-04: unique per invocation
  it("two createRun calls produce different run IDs", async () => {
    const s1 = await mgr.createRun("/p", [{ number: 1, name: "A" }]);
    // Small delay to ensure different timestamp
    await new Promise((r) => setTimeout(r, 5));
    const s2 = await mgr.createRun("/p", [{ number: 1, name: "A" }]);
    expect(s1.runId).not.toBe(s2.runId);
  });

  it("listRuns returns created run IDs", async () => {
    await mgr.createRun("/p", [{ number: 1, name: "A" }]);
    const runs = await mgr.listRuns();
    expect(runs.length).toBeGreaterThanOrEqual(1);
    expect(runs[0]).toMatch(/^run-\d+$/);
  });
});
