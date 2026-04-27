/**
 * Integration test: validates all 6 spec checks from Phase 4 success criteria.
 *
 * Strategy: test MCP tool handlers directly by mocking StateManager,
 * ArtifactReader, and RunOrchestrator. No Agent SDK invoked.
 * The MCP tool handlers are pure functions that wire dependencies — isolating them
 * lets us assert the correct shape of responses, fire-and-forget behavior, and
 * autonomy mode wiring without spinning up the full orchestration stack.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StateManager } from "../state/manager.js";
import { ArtifactReader } from "../artifacts/reader.js";
import { registerRunFullLifecycle } from "./run-full-lifecycle.js";
import { registerRunPhase } from "./run-phase.js";
import { registerGetRunStatus } from "./get-run-status.js";
import { registerDryRun } from "./dry-run.js";
import type { RunState } from "../state/types.js";

// ---------------------------------------------------------------------------
// Mock RunOrchestrator so no Agent SDK / FS calls happen in these tests
// ---------------------------------------------------------------------------
let _orchestratorRunSpy: ReturnType<typeof vi.fn>;

vi.mock("../execution/orchestrator.js", () => {
  class RunOrchestrator {
    constructor(_sm: unknown, _cfg?: unknown, _rw?: unknown, _autonomy?: unknown) {}
    run(...args: unknown[]) {
      return _orchestratorRunSpy(...args);
    }
  }
  return { RunOrchestrator };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRoadmap(phases: Array<{ number: number; name: string }>) {
  return { phases };
}

function makeRunState(overrides: Partial<RunState> = {}): RunState {
  return {
    runId: "run-test-123",
    projectPath: "/test/project",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    phases: [
      { number: 1, name: "Phase 1", status: "pending" },
      { number: 2, name: "Phase 2", status: "pending" },
    ],
    deferredTests: [],
    ...overrides,
  };
}

/**
 * Build a McpServer with all four tools registered against the given mocked
 * stateManager and artifactReader, then retrieve a tool's handler by name.
 *
 * We access the internal tool registry via the _registeredTools map that the
 * MCP SDK exposes on McpServer instances.
 */
function buildServerAndGetHandler(
  stateManager: StateManager,
  artifactReader: ArtifactReader,
  toolName: string
): (args: Record<string, unknown>) => Promise<unknown> {
  const server = new McpServer({ name: "autogsd-test", version: "0.0.0" });
  registerRunFullLifecycle(server, stateManager, artifactReader);
  registerRunPhase(server, stateManager, artifactReader);
  registerGetRunStatus(server, stateManager, artifactReader);
  registerDryRun(server, stateManager, artifactReader);

  // McpServer stores registered tools in a plain object keyed by tool name (SDK v1.x).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools = (server as unknown as { _registeredTools: Record<string, { handler: (args: Record<string, unknown>) => Promise<unknown> }> })._registeredTools;

  const entry = tools[toolName];
  if (!entry) throw new Error(`Tool not registered: ${toolName}`);
  return entry.handler;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("MCP tool handlers — 6 spec checks (DLVR-01 through AUTO-03)", () => {
  let stateManager: StateManager;
  let artifactReader: ArtifactReader;

  beforeEach(() => {
    vi.clearAllMocks();

    _orchestratorRunSpy = vi.fn();

    stateManager = new StateManager();
    stateManager.createRun = vi.fn();
    stateManager.readState = vi.fn();
    stateManager.writeState = vi.fn().mockResolvedValue(undefined);
    stateManager.listRuns = vi.fn().mockResolvedValue([]);

    artifactReader = new ArtifactReader();
    artifactReader.readRoadmap = vi.fn();
  });

  // -------------------------------------------------------------------------
  // Check 1 (DLVR-01): run-full-lifecycle returns runId immediately
  // -------------------------------------------------------------------------
  it("Check 1 (DLVR-01): run-full-lifecycle returns runId without waiting for orchestration", async () => {
    const state = makeRunState();
    vi.mocked(artifactReader.readRoadmap).mockResolvedValue(
      makeRoadmap([{ number: 1, name: "Phase 1" }, { number: 2, name: "Phase 2" }])
    );
    vi.mocked(stateManager.createRun).mockResolvedValue(state);

    // Orchestrator.run is slow — we simulate that by returning a never-settling promise
    _orchestratorRunSpy.mockReturnValue(new Promise(() => {}));

    const handler = buildServerAndGetHandler(stateManager, artifactReader, "autogsd-run-full-lifecycle");
    const result = await handler({ projectPath: "/test/project" }) as { content: Array<{ text: string }> };

    const body = JSON.parse(result.content[0]!.text);
    expect(body.runId).toBe("run-test-123");
    expect(body.phases).toBe(2);
    // Orchestrator started but we didn't await it
    expect(_orchestratorRunSpy).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // Check 2 (DLVR-02): run-phase targets specific phase and returns runId
  // -------------------------------------------------------------------------
  it("Check 2 (DLVR-02): run-phase creates run and targets specific phase number", async () => {
    const state = makeRunState();
    vi.mocked(artifactReader.readRoadmap).mockResolvedValue(
      makeRoadmap([{ number: 1, name: "Phase 1" }, { number: 2, name: "Phase 2" }])
    );
    vi.mocked(stateManager.createRun).mockResolvedValue(state);
    _orchestratorRunSpy.mockReturnValue(new Promise(() => {}));

    const handler = buildServerAndGetHandler(stateManager, artifactReader, "autogsd-run-phase");
    const result = await handler({ projectPath: "/test/project", phase: 2 }) as { content: Array<{ text: string }> };

    const body = JSON.parse(result.content[0]!.text);
    expect(body.runId).toBe("run-test-123");
    expect(body.phase).toBe(2);
    // Orchestrator called with { phases: [2] } rerunConfig
    expect(_orchestratorRunSpy).toHaveBeenCalledWith("run-test-123", { phases: [2] });
  });

  // -------------------------------------------------------------------------
  // Check 3 (DLVR-03): get-run-status returns correct shape
  // -------------------------------------------------------------------------
  it("Check 3 (DLVR-03): get-run-status returns status/currentPhase/completedPhases/deferredTests", async () => {
    const state = makeRunState({
      phases: [
        { number: 1, name: "Phase 1", status: "complete" },
        { number: 2, name: "Phase 2", status: "running" },
      ],
      deferredTests: ["Test login flow"],
    });
    vi.mocked(stateManager.readState).mockResolvedValue(state);

    const handler = buildServerAndGetHandler(stateManager, artifactReader, "autogsd-get-run-status");
    const result = await handler({ runId: "run-test-123" }) as { content: Array<{ text: string }> };

    const body = JSON.parse(result.content[0]!.text);
    expect(body.runId).toBe("run-test-123");
    expect(body.status).toBe("running");
    expect(body.currentPhase).toEqual({ number: 2, name: "Phase 2" });
    expect(body.completedPhases).toEqual([{ number: 1, name: "Phase 1" }]);
    expect(body.deferredTests).toEqual(["Test login flow"]);
  });

  // -------------------------------------------------------------------------
  // Check 4 (DLVR-06): dry-run returns preview without writing state files
  // -------------------------------------------------------------------------
  it("Check 4 (DLVR-06): dry-run returns preview with no state writes", async () => {
    vi.mocked(artifactReader.readRoadmap).mockResolvedValue(
      makeRoadmap([{ number: 1, name: "Foundation" }, { number: 2, name: "Delivery" }])
    );

    const handler = buildServerAndGetHandler(stateManager, artifactReader, "autogsd-dry-run");
    const result = await handler({ projectPath: "/test/project" }) as { content: Array<{ text: string }> };

    const body = JSON.parse(result.content[0]!.text);
    expect(body.totalPhases).toBe(2);
    expect(body.phases).toHaveLength(2);
    expect(body.phases[0]).toMatchObject({ number: 1, name: "Foundation", wouldExecute: true });
    expect(body.note).toBe("No state changes made");

    // Critical: no state files written
    expect(stateManager.createRun).not.toHaveBeenCalled();
    expect(stateManager.writeState).not.toHaveBeenCalled();
    expect(_orchestratorRunSpy).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Check 5 (AUTO-01/02): Default autonomy is full — all phases run without pausing
  // -------------------------------------------------------------------------
  it("Check 5 (AUTO-01/02): default autonomy is full — orchestrator.run called without gated config", async () => {
    const state = makeRunState();
    vi.mocked(artifactReader.readRoadmap).mockResolvedValue(
      makeRoadmap([{ number: 1, name: "Phase 1" }, { number: 2, name: "Phase 2" }])
    );
    vi.mocked(stateManager.createRun).mockResolvedValue(state);
    // Full mode: orchestrator runs to completion (no gatePaused)
    _orchestratorRunSpy.mockResolvedValue({ ...state, phases: state.phases.map(p => ({ ...p, status: "complete" as const })) });

    const handler = buildServerAndGetHandler(stateManager, artifactReader, "autogsd-run-full-lifecycle");
    await handler({ projectPath: "/test/project" });

    // Orchestrator was invoked exactly once with full runId (fire-and-forget)
    expect(_orchestratorRunSpy).toHaveBeenCalledTimes(1);
    expect(_orchestratorRunSpy).toHaveBeenCalledWith("run-test-123");
  });

  // -------------------------------------------------------------------------
  // Check 6 (AUTO-03): Gated mode — get-run-status shows partial completion
  // -------------------------------------------------------------------------
  it("Check 6 (AUTO-03): after gated pause, get-run-status shows partial completion and pending phases", async () => {
    // Simulate state after gated pause: phase 1 complete, phase 2 still pending
    const gatedState = makeRunState({
      phases: [
        { number: 1, name: "Phase 1", status: "complete" },
        { number: 2, name: "Phase 2", status: "pending" },
      ],
    });
    vi.mocked(stateManager.readState).mockResolvedValue(gatedState);

    const handler = buildServerAndGetHandler(stateManager, artifactReader, "autogsd-get-run-status");
    const result = await handler({ runId: "run-test-123" }) as { content: Array<{ text: string }> };

    const body = JSON.parse(result.content[0]!.text);
    // After first phase completed in gated mode, status is pending (not running, not complete)
    expect(body.status).toBe("pending");
    expect(body.completedPhases).toHaveLength(1);
    expect(body.completedPhases[0]).toEqual({ number: 1, name: "Phase 1" });
    // Phase 2 is still pending — run can be resumed
    expect(body.currentPhase).toEqual({ number: 2, name: "Phase 2" });
  });
});
