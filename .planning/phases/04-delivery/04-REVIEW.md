---
phase: 04-delivery
reviewed: 2026-04-27T12:00:00Z
depth: standard
files_reviewed: 12
files_reviewed_list:
  - SKILL.md
  - src/autonomy/config.ts
  - src/execution/orchestrator.test.ts
  - src/execution/orchestrator.ts
  - src/server.smoke.test.ts
  - src/server.ts
  - src/state/schema.ts
  - src/tools/dry-run.ts
  - src/tools/get-run-status.ts
  - src/tools/run-full-lifecycle.test.ts
  - src/tools/run-full-lifecycle.ts
  - src/tools/run-phase.ts
findings:
  critical: 1
  warning: 3
  info: 2
  total: 6
status: issues_found
---

# Phase 4: Code Review Report

**Reviewed:** 2026-04-27T12:00:00Z
**Depth:** standard
**Files Reviewed:** 12
**Status:** issues_found

## Summary

Reviewed the MCP tool handlers, orchestration engine, autonomy config, state schema, and tests. The code is well-structured with clean separation of concerns. However, there is one critical gap where the documented gated autonomy mode is not wired into any tool handler, making it unreachable by callers. Several schema and error-handling issues also warrant attention.

## Critical Issues

### CR-01: Gated autonomy mode not wired into tool handlers -- documented feature is unreachable

**File:** `src/tools/run-full-lifecycle.ts:27`
**Issue:** SKILL.md documents `/autogsd run --gated <projectPath>` with autonomy mode `gated`, and the orchestrator fully supports it (tested in orchestrator.test.ts Tests 12-13). However, `registerRunFullLifecycle` creates `new RunOrchestrator(stateManager)` without accepting or forwarding an autonomy mode parameter. The tool's Zod input schema has no `autonomy` or `mode` field. This means callers have no way to invoke gated mode through the MCP interface -- the feature is dead on arrival.
**Fix:** Add an optional `autonomyMode` parameter to the tool schema and forward it to `RunOrchestrator`:
```typescript
{
  projectPath: z.string().describe("Absolute path to the project root"),
  autonomyMode: z.enum(["full", "gated", "manual"]).optional().describe("Autonomy mode: full (default), gated (pause after each phase), manual"),
},
async ({ projectPath, autonomyMode }) => {
  // ...
  const autonomy = autonomyMode ? { mode: autonomyMode } : undefined;
  const orchestrator = new RunOrchestrator(stateManager, undefined, undefined, autonomy);
  // ...
}
```

## Warnings

### WR-01: DeferredTestEntrySchema defined but unused -- schema mismatch with RunStateSchema

**File:** `src/state/schema.ts:3-8` vs `src/state/schema.ts:35`
**Issue:** `DeferredTestEntrySchema` defines a structured object with `phase`, `instruction`, `timestamp`, and `gsdContext` fields. But `RunStateSchema.deferredTests` is typed as `z.array(z.string())` -- a plain string array. The structured schema is dead code, and when the orchestrator eventually writes real deferred test entries (not just strings), the runtime schema validation will reject them or the data will lose structure.
**Fix:** Either use the structured schema in `RunStateSchema`:
```typescript
deferredTests: z.array(DeferredTestEntrySchema),
```
Or remove `DeferredTestEntrySchema` if string-only deferred tests are the intended design. The current state is contradictory.

### WR-02: Fire-and-forget orchestration swallows all errors silently

**File:** `src/tools/run-full-lifecycle.ts:28-29`, `src/tools/run-phase.ts:51-52`
**Issue:** Both tool handlers use `void orchestrator.run(runId).catch((err) => { logger.error(...) })`. If `orchestrator.run` throws a `RunHaltError` or `PhaseAbortedError`, the error is logged but the run state may be left in an inconsistent status (e.g., phase stuck in `running` forever). There is no mechanism to mark the run as failed in the catch handler, and no way for the caller to learn the run failed except by polling status and finding a stale `running` state.
**Fix:** In the `.catch` handler, update the run state to reflect failure:
```typescript
void orchestrator.run(runId).catch(async (err) => {
  logger.error({ runId, err }, "Run failed");
  try {
    const state = await stateManager.readState(runId);
    // Mark any running phases as failed
    const updated = {
      ...state,
      updatedAt: new Date().toISOString(),
      phases: state.phases.map(p =>
        p.status === "running" ? { ...p, status: "failed" as const, error: String(err) } : p
      ),
    };
    await stateManager.writeState(updated);
  } catch { /* state cleanup is best-effort */ }
});
```

### WR-03: run-phase iterates all runs sequentially to find project match

**File:** `src/tools/run-phase.ts:25-32`
**Issue:** `listRuns()` returns all run IDs, then each is read from disk via `readState(id)` in a serial loop to match `projectPath`. With many runs, this creates unnecessary latency and disk I/O. More importantly, if any `readState` call throws (e.g., corrupted JSON file), the entire `run-phase` tool call fails -- there is no error handling inside the loop.
**Fix:** Wrap the inner `readState` call in try/catch to skip corrupted runs, and consider adding a project-path index or `findRunByProject` method to `StateManager`:
```typescript
for (const id of existingRuns) {
  try {
    const s = await stateManager.readState(id);
    if (s.projectPath === projectPath) {
      runId = id;
      break;
    }
  } catch {
    logger.warn({ runId: id }, "Skipping unreadable run state");
  }
}
```

## Info

### IN-01: DeferredTestEntrySchema is exported but never imported anywhere

**File:** `src/state/schema.ts:3-8`
**Issue:** `DeferredTestEntrySchema` and its inferred type `DeferredTestEntry` are exported but not consumed by any module. This is dead code that may confuse future developers about the intended shape of deferred test data.
**Fix:** Remove if string-only design is final, or wire it into `RunStateSchema.deferredTests` per WR-01.

### IN-02: Test file accesses McpServer internals via _registeredTools

**File:** `src/tools/run-full-lifecycle.test.ts:79`
**Issue:** The test helper `buildServerAndGetHandler` casts `server` to access `_registeredTools`, a private/internal property of the MCP SDK. This is fragile and will break if the SDK changes its internals in a minor version bump.
**Fix:** Consider using the SDK's public API for testing (e.g., connecting a test client via in-memory transport) or at minimum pin the SDK version tightly and document this coupling.

---

_Reviewed: 2026-04-27T12:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
