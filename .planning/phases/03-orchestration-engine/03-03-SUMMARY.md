---
phase: 03-orchestration-engine
plan: "03"
subsystem: execution
tags: [idle-detection, auto-continue, deferred-test-capture, selective-rerun, report-generation]
dependency_graph:
  requires: [03-01, 03-02]
  provides: [full-orchestration-loop, auto-continue, selective-rerun, report-on-completion]
  affects: [src/execution/phase-executor.ts, src/execution/orchestrator.ts]
tech_stack:
  added: []
  patterns:
    - abort-plus-reinvoke for auto-continue (avoids unstable V2 SDK session API)
    - targetPhaseNumbers Set computed from original state before reset to avoid post-reset status confusion
key_files:
  created: []
  modified:
    - src/execution/phase-executor.ts
    - src/execution/orchestrator.ts
    - src/execution/orchestrator.test.ts
decisions:
  - V2 SDK session API (unstable_v2_createSession) exists but is prefixed unstable -- use abort + re-invoke pattern instead
  - targetPhaseNumbers computed from original state before failed->pending reset to prevent skip logic from misreading post-reset statuses
metrics:
  duration: 15m
  completed: "2026-04-27"
  tasks: 2
  files: 3
---

# Phase 03 Plan 03: Wire Orchestration Engine Summary

Full orchestration loop connected: IdleDetector, DeferredTestCapture, and ReportWriter wired into PhaseExecutor and RunOrchestrator with auto-continue and selective re-run.

## Tasks Completed

| # | Name | Commit | Files |
|---|------|--------|-------|
| 0 | Verify SDK message types and V2 availability | (no files) | node_modules inspection |
| 1 | Wire IdleDetector and DeferredTestCapture into PhaseExecutor | 5e77c9f | src/execution/phase-executor.ts |
| 2 | Add selective re-run and report generation to RunOrchestrator | d46b659 | src/execution/orchestrator.ts, orchestrator.test.ts |

## What Was Built

**Task 0:** SDK inspection revealed `unstable_v2_createSession` exists but is prefixed `unstable_` — abort + re-invoke pattern used instead. Message type `"assistant"` with `content[]` blocks confirmed as the scan target.

**Task 1 (phase-executor.ts):**
- Added `idleTimeoutMs: number` to `SafetyConfig` (default 30s)
- `DeferredTestWriter` and `DeferredTestCapture` instantiated inside `run()` using `state.runId` for path derivation
- Query loop refactored into `while (!resultMessage)` with per-iteration `AbortController` and `IdleDetector`
- Wall-time timer uses separate `wallController`; propagated into each `queryController`
- On idle: `idleFired = true`, abort query, increment `continueCount`, set `currentPrompt = "continue"`, re-enter loop
- `PhaseAbortedError` thrown when `continueCount > maxContinues`
- `idleDetector.dispose()` called in `finally` block of inner try and on every exit path

**Task 2 (orchestrator.ts + orchestrator.test.ts):**
- `shouldRunPhase()` helper encapsulates eligibility logic
- `targetPhaseNumbers: Set<number>` computed from original state before reset — prevents skip logic from misreading post-reset statuses
- Failed target phases reset to `pending` before loop; non-target pending phases skipped by marking complete in local memory
- `ReportWriter.generate()` called after loop exits
- Constructor accepts optional `reportWriter` for dependency injection
- 3 new tests (8-10) cover: explicit phases list, auto-detect failed, complete phases always skipped

## Test Results

74 tests pass across 11 test files (0 failures).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test 9 skip logic used post-reset status**
- **Found during:** Task 2 first test run
- **Issue:** `shouldRunPhase` called in skip branch checked `phase.status === "failed"` but phases had already been reset to `"pending"`, causing auto-detect re-run to skip the target phase
- **Fix:** Replaced `shouldRunPhase` skip check with `targetPhaseNumbers.has(phase.number)` — computed from original state before reset
- **Files modified:** src/execution/orchestrator.ts
- **Commit:** d46b659

## Known Stubs

None.

## Threat Flags

None — no new network endpoints, auth paths, or trust boundary changes. runId path construction uses `path.join` (T-03-06 mitigated). Auto-continue bounded by `maxContinues` (T-03-07 mitigated). RerunConfig phase numbers matched against `phase.number` (T-03-05 mitigated).

## Self-Check: PASSED

- src/execution/phase-executor.ts: exists, contains `idleDetector.onOutput`, `await capture.scan`, `currentPrompt = "continue"`, `idleDetector.dispose()`
- src/execution/orchestrator.ts: exists, contains `ReportWriter`, `shouldRunPhase`, `RerunConfig`, `this.reportWriter.generate`
- src/execution/orchestrator.test.ts: exists, contains `describe("selective re-run"`, Tests 8/9/10
- Commits 5e77c9f and d46b659 exist in git log
- 74/74 tests pass
