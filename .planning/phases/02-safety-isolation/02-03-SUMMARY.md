---
phase: 02-safety-isolation
plan: "03"
subsystem: execution
tags: [orchestrator, state-management, safety, isolation, tdd]
dependency_graph:
  requires: [02-01, 02-02]
  provides: [RunOrchestrator, findNextIncompletePhase-fix]
  affects: [src/execution/orchestrator.ts, src/state/manager.ts]
tech_stack:
  added: []
  patterns: [sequential-phase-loop, re-throw-on-halt, class-mock-via-closure]
key_files:
  created:
    - src/execution/orchestrator.ts
    - src/execution/orchestrator.test.ts
  modified:
    - src/state/manager.ts
decisions:
  - findNextIncompletePhase now uses explicit pending/running check instead of negating complete — failed phases no longer trigger re-execution
  - RunOrchestrator re-throws RunHaltError and PhaseAbortedError after logging — caller owns halt semantics
  - PhaseExecutor mock uses module-level closure spy (_runSpy) so the class constructor works correctly with new
metrics:
  duration_minutes: 25
  completed_date: "2026-04-26"
  tasks_completed: 2
  files_changed: 3
---

# Phase 02 Plan 03: RunOrchestrator and findNextIncompletePhase Fix Summary

**One-liner:** Sequential RunOrchestrator driving PhaseExecutor per-phase with re-throw halt semantics and running-state resumability.

## What Was Built

### Task 1: Fix findNextIncompletePhase + RunOrchestrator (feat commit 75edfb2)

Fixed `src/state/manager.ts` line 56: changed `p.status !== "complete"` to `p.status === "pending" || p.status === "running"`. This prevents "failed" phases from being re-executed on resume (SAFE-05 behavior).

Created `src/execution/orchestrator.ts` with `RunOrchestrator` class:
- Constructor takes `StateManager` and optional `SafetyConfig`, creates `PhaseExecutor` internally
- `run(runId)` loop: reads state, calls `findNextIncompletePhase`, delegates to `executor.run(phaseIndex, state)`
- Catches `RunHaltError` and `PhaseAbortedError`, logs each, then re-throws — no swallowing
- Never accesses raw subagent output — only sees `RunState` returned by `PhaseExecutor` (ISOL-02)

### Task 2: Unit tests (test commit 71dd611)

Created `src/execution/orchestrator.test.ts` with 7 tests in `describe("RunOrchestrator")`:

- **Tests 1-3** (`findNextIncompletePhase`): running=resumable, all-complete=null, failed+complete=null
- **Test 4**: successful 2-phase run — both reach complete
- **Test 5**: RunHaltError halts run, phase 2 never attempted
- **Test 6**: PhaseAbortedError propagates
- **Test 7**: resume — only phase 1 executed when phase 0 already complete

All 47 project tests pass.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] PhaseExecutor vi.mock arrow function not usable as constructor**
- **Found during:** Task 2 test run
- **Issue:** `vi.mock("./phase-executor.js")` auto-mock and `vi.fn().mockImplementation(() => obj)` both fail when `new PhaseExecutor()` is called because arrow functions cannot be constructors
- **Fix:** Used module-level closure pattern — mock factory exports a real `class PhaseExecutor` whose `run()` delegates to a module-scoped `_runSpy`, reassigned in `beforeEach`
- **Files modified:** src/execution/orchestrator.test.ts
- **Commit:** 71dd611

## Threat Mitigations Applied

| Threat ID | Mitigation |
|-----------|-----------|
| T-02-07 | Orchestrator re-throws immediately — no retry loop possible |
| T-02-08 | Only RunState crosses boundary; raw transcript never accessed |

## Self-Check: PASSED

- src/execution/orchestrator.ts — FOUND
- src/execution/orchestrator.test.ts — FOUND
- src/state/manager.ts (modified) — FOUND
- Commit 75edfb2 — FOUND
- Commit 71dd611 — FOUND
- npx tsc --noEmit — exits 0
- npx vitest run — 47/47 pass
