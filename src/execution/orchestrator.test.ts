import { describe, it, expect, vi, beforeEach } from "vitest";
import { RunOrchestrator } from "./orchestrator.js";
import { RunHaltError, PhaseAbortedError } from "./errors.js";
import { StateManager } from "../state/manager.js";
import type { RunState } from "../state/types.js";

// Shared run spy — assigned before each test
let _runSpy: ReturnType<typeof vi.fn>;

vi.mock("./phase-executor.js", () => {
  class PhaseExecutor {
    run(...args: unknown[]) { return _runSpy(...args); }
  }
  return { PhaseExecutor, DEFAULT_SAFETY_CONFIG: { wallTimeMs: 1800000, maxContinues: 5, maxTurns: 50 } };
});

import { PhaseExecutor } from "./phase-executor.js";

function makeRunState(phases: Array<{ status: string; name?: string }>): RunState {
  return {
    runId: "run-test-orchestrator",
    projectPath: "/test/project",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    phases: phases.map((p, i) => ({
      number: i + 1,
      name: p.name ?? `Phase ${i + 1}`,
      status: p.status as RunState["phases"][number]["status"],
    })),
    deferredTests: [],
  };
}

describe("RunOrchestrator", () => {
  let mockStateManager: StateManager;
  let runSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();

    // Real StateManager — findNextIncompletePhase is a pure method (no FS)
    mockStateManager = new StateManager();
    // Stub FS methods to avoid disk I/O
    mockStateManager.readState = vi.fn();
    mockStateManager.writeState = vi.fn().mockResolvedValue(undefined);
    mockStateManager.listRuns = vi.fn().mockResolvedValue([]);

    // Assign the module-level spy used by the PhaseExecutor mock class
    runSpy = vi.fn();
    _runSpy = runSpy;
  });

  describe("findNextIncompletePhase", () => {
    it("Test 1: returns index for 'running' phase (treats running as resumable)", () => {
      const state = makeRunState([{ status: "complete" }, { status: "running" }, { status: "pending" }]);
      expect(mockStateManager.findNextIncompletePhase(state)).toBe(1);
    });

    it("Test 2: returns null when all phases are 'complete'", () => {
      const state = makeRunState([{ status: "complete" }, { status: "complete" }]);
      expect(mockStateManager.findNextIncompletePhase(state)).toBeNull();
    });

    it("Test 3: skips 'failed' phases - returns null if only failed + complete remain", () => {
      const state = makeRunState([{ status: "complete" }, { status: "failed" }]);
      expect(mockStateManager.findNextIncompletePhase(state)).toBeNull();
    });
  });

  describe("RunOrchestrator loop", () => {
    it("Test 4: completes all phases successfully", async () => {
      const initialState = makeRunState([{ status: "pending" }, { status: "pending" }]);
      const afterPhase0 = makeRunState([{ status: "complete" }, { status: "pending" }]);
      const afterPhase1 = makeRunState([{ status: "complete" }, { status: "complete" }]);

      vi.mocked(mockStateManager.readState).mockResolvedValue(initialState);
      runSpy.mockResolvedValueOnce(afterPhase0).mockResolvedValueOnce(afterPhase1);

      const orchestrator = new RunOrchestrator(mockStateManager);
      const result = await orchestrator.run("run-test-orchestrator");

      expect(runSpy).toHaveBeenCalledTimes(2);
      expect(result.phases[0]!.status).toBe("complete");
      expect(result.phases[1]!.status).toBe("complete");
    });

    it("Test 5: halts on RunHaltError and phase 2 is never attempted", async () => {
      const initialState = makeRunState([{ status: "pending" }, { status: "pending" }]);
      const afterPhase0 = makeRunState([{ status: "complete" }, { status: "pending" }]);

      vi.mocked(mockStateManager.readState).mockResolvedValue(initialState);
      runSpy
        .mockResolvedValueOnce(afterPhase0)
        .mockRejectedValueOnce(new RunHaltError("build failed", 1));

      const orchestrator = new RunOrchestrator(mockStateManager);
      await expect(orchestrator.run("run-test-orchestrator")).rejects.toThrow(RunHaltError);

      // Called twice: phase 0 succeeded, phase 1 threw
      expect(runSpy).toHaveBeenCalledTimes(2);
    });

    it("Test 6: halts on PhaseAbortedError", async () => {
      const initialState = makeRunState([{ status: "pending" }]);

      vi.mocked(mockStateManager.readState).mockResolvedValue(initialState);
      runSpy.mockRejectedValueOnce(new PhaseAbortedError("safety cap exceeded", 0));

      const orchestrator = new RunOrchestrator(mockStateManager);
      await expect(orchestrator.run("run-test-orchestrator")).rejects.toThrow(PhaseAbortedError);
    });

    it("Test 7: resumes from incomplete phase - only executes pending phase", async () => {
      const initialState = makeRunState([{ status: "complete" }, { status: "pending" }]);
      const afterPhase1 = makeRunState([{ status: "complete" }, { status: "complete" }]);

      vi.mocked(mockStateManager.readState).mockResolvedValue(initialState);
      runSpy.mockResolvedValueOnce(afterPhase1);

      const orchestrator = new RunOrchestrator(mockStateManager);
      await orchestrator.run("run-test-orchestrator");

      // Executor called exactly once with phaseIndex=1
      expect(runSpy).toHaveBeenCalledTimes(1);
      expect(runSpy).toHaveBeenCalledWith(1, initialState);
    });
  });
});
