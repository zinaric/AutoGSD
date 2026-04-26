import { describe, it, expect, vi, beforeEach } from "vitest";
import { PhaseExecutor } from "./phase-executor.js";
import { PhaseAbortedError, RunHaltError } from "./errors.js";
import type { RunState } from "../state/types.js";

// Mock the claude-agent-sdk query function
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: vi.fn(),
}));

import { query } from "@anthropic-ai/claude-agent-sdk";
const mockQuery = query as ReturnType<typeof vi.fn>;

// Helper: create a mock async iterable that yields a result with structured_output
function createMockQueryResult(structuredOutput: unknown) {
  return async function* () {
    yield { type: "result", subtype: "success", structured_output: structuredOutput };
  };
}

// Helper: create base RunState with one pending phase
function makeState(overrides?: Partial<RunState>): RunState {
  return {
    runId: "run-test-123",
    projectPath: "/test/project",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    phases: [
      { number: 1, name: "Foundation", status: "pending" },
    ],
    deferredTests: [],
    ...overrides,
  };
}

// Mock StateManager (no filesystem I/O)
function makeMockStateManager() {
  return {
    writeState: vi.fn().mockResolvedValue(undefined),
    readState: vi.fn(),
    findNextIncompletePhase: vi.fn(),
    createRun: vi.fn(),
    listRuns: vi.fn(),
  };
}

describe("PhaseExecutor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Test 1: successful phase transitions PENDING->RUNNING->COMPLETE and merges deferred tests", async () => {
    const stateManager = makeMockStateManager();
    const executor = new PhaseExecutor(stateManager as never);

    const summary = {
      phase: "1",
      status: "done",
      summary: "Phase completed successfully",
      deferred_tests: ["test-A", "test-B"],
      errors: [],
    };
    mockQuery.mockImplementation(createMockQueryResult(summary));

    const state = makeState();
    const result = await executor.run(0, state);

    // State transitions: writeState called at least 3 times
    // (RUNNING transition, COMPLETE transition, deferred tests merge)
    expect(stateManager.writeState).toHaveBeenCalledTimes(3);

    // First writeState call: status should be "running"
    const firstCall = (stateManager.writeState.mock.calls[0] as [RunState])[0];
    expect(firstCall.phases[0]!.status).toBe("running");

    // Second writeState call: status should be "complete"
    const secondCall = (stateManager.writeState.mock.calls[1] as [RunState])[0];
    expect(secondCall.phases[0]!.status).toBe("complete");

    // Final result has deferred tests merged
    expect(result.deferredTests).toEqual(["test-A", "test-B"]);
  });

  it("Test 2: wall-time abort writes FAILED state with wall-time diagnostic", async () => {
    const stateManager = makeMockStateManager();
    const executor = new PhaseExecutor(stateManager as never, { wallTimeMs: 100 });

    // Mock query that hangs until the abortController fires
    mockQuery.mockImplementation(({ options }: { options: { abortController: AbortController } }) => {
      return (async function* () {
        // Wait until the signal fires, then stop (simulates SDK respecting abort)
        await new Promise<void>((resolve) => {
          options.abortController.signal.addEventListener("abort", () => resolve(), { once: true });
        });
        // Don't yield — generator ends after abort, causing the for-await loop to exit
      })();
    });

    const state = makeState();
    const start = Date.now();

    await expect(executor.run(0, state)).rejects.toThrow(RunHaltError);

    // Should complete within 1 second, not 30 minutes
    expect(Date.now() - start).toBeLessThan(1000);

    // Find the FAILED state write (last writeState with status "failed")
    const calls = stateManager.writeState.mock.calls as Array<[RunState]>;
    const failedCall = calls.find(([s]) => s.phases[0]!.status === "failed");
    expect(failedCall).toBeDefined();
    expect(failedCall![0].phases[0]!.error).toMatch(/wall-time cap exceeded/i);
  });

  it("Test 3: invalid structured output writes FAILED state with diagnostic", async () => {
    const stateManager = makeMockStateManager();
    const executor = new PhaseExecutor(stateManager as never);

    // Return result with no structured_output
    mockQuery.mockImplementation(async function* () {
      yield { type: "result", subtype: "success" }; // no structured_output field
    });

    const state = makeState();

    await expect(executor.run(0, state)).rejects.toThrow(RunHaltError);

    const calls = stateManager.writeState.mock.calls as Array<[RunState]>;
    const failedCall = calls.find(([s]) => s.phases[0]!.status === "failed");
    expect(failedCall).toBeDefined();
    expect(failedCall![0].phases[0]!.error).toMatch(/did not return valid structured summary/i);
  });

  it("Test 4: subagent status 'failed' transitions phase to FAILED with errors", async () => {
    const stateManager = makeMockStateManager();
    const executor = new PhaseExecutor(stateManager as never);

    const summary = {
      phase: "1",
      status: "failed",
      summary: "Phase encountered build error",
      deferred_tests: [],
      errors: ["build failed"],
    };
    mockQuery.mockImplementation(createMockQueryResult(summary));

    const state = makeState();
    const result = await executor.run(0, state);

    // Phase status should be "failed"
    const failedWrite = (stateManager.writeState.mock.calls as Array<[RunState]>)
      .find(([s]) => s.phases[0]!.status === "failed");
    expect(failedWrite).toBeDefined();
    expect(failedWrite![0].phases[0]!.error).toContain("build failed");

    // Result state also reflects failure
    expect(result.phases[0]!.error).toContain("build failed");
  });

  it("Test 5: circuit breaker fires PhaseAbortedError on repeated identical calls", async () => {
    const stateManager = makeMockStateManager();
    // max=2: guard throws when the same prompt is seen twice consecutively without reset
    const executor = new PhaseExecutor(stateManager as never, { maxContinues: 2 });

    // Return invalid output so run() throws (no reset() called on failure path)
    mockQuery.mockImplementation(async function* () {
      yield { type: "result", subtype: "success" }; // no structured_output → validation fails
    });

    const state = makeState();

    // First call: check() sets lastHash+count=1, run fails (no reset)
    await expect(executor.run(0, state)).rejects.toThrow(RunHaltError);

    // Second call: same prompt → count=2 >= max=2 → PhaseAbortedError thrown by check()
    await expect(executor.run(0, state)).rejects.toThrow(PhaseAbortedError);
  });

  it("Test 6: non-recoverable error throws RunHaltError with phaseIndex and lastState", async () => {
    const stateManager = makeMockStateManager();
    const executor = new PhaseExecutor(stateManager as never);

    // Mock query that throws a generic error
    mockQuery.mockImplementation(async function* () {
      throw new Error("Unexpected SDK failure");
      yield; // make TS happy with generator signature
    });

    const state = makeState();

    let caughtError: unknown;
    try {
      await executor.run(0, state);
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(RunHaltError);
    const halt = caughtError as RunHaltError;
    expect(halt.phaseIndex).toBe(0);
    expect(halt.lastState).toBeDefined();
    expect(halt.message).toContain("Unexpected SDK failure");
  });
});
