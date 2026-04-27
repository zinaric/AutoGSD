---
phase: 03-orchestration-engine
plan: "01"
subsystem: orchestration
tags: [schema, idle-detection, deferred-tests, jsonl, tdd]
dependency_graph:
  requires: []
  provides: [DeferredTestEntrySchema, RerunConfigSchema, IdleDetector, DeferredTestWriter]
  affects: [03-02, 03-03]
tech_stack:
  added: []
  patterns: [callback-based timer, JSONL append, error-swallowing writer]
key_files:
  created:
    - src/execution/idle-detector.ts
    - src/execution/idle-detector.test.ts
    - src/reporting/deferred-test-writer.ts
    - src/reporting/deferred-test-writer.test.ts
  modified:
    - src/state/schema.ts
decisions:
  - IdleDetector uses no external imports — callback-based design mirrors circuit-breaker pattern
  - DeferredTestWriter swallows JSONL write errors to prevent phase crashes
  - DeferredTestEntrySchema tests colocated in idle-detector.test.ts (small addition, same plan scope)
metrics:
  duration: "~10 minutes"
  completed: "2026-04-27"
  tasks: 2
  files: 5
---

# Phase 3 Plan 1: Foundational Orchestration Modules Summary

**One-liner:** DeferredTestEntry Zod schema, IdleDetector (timeout + regex pattern fire), and DeferredTestWriter (JSONL append with error swallowing) — 11 tests all passing.

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | DeferredTestEntry schema + IdleDetector | bf7992a | schema.ts, idle-detector.ts, idle-detector.test.ts |
| 2 | DeferredTestWriter with JSONL append | b190ee4 | deferred-test-writer.ts, deferred-test-writer.test.ts |

## What Was Built

**DeferredTestEntrySchema** (`src/state/schema.ts`): Zod object schema with phase, instruction, timestamp, gsdContext fields. `RerunConfigSchema` with optional phases array also added. `RunStateSchema.deferredTests` left as `z.array(z.string())` — JSONL is the authoritative store per RESEARCH.md.

**IdleDetector** (`src/execution/idle-detector.ts`): Callback-based class. Starts timeout on construction, resets on each `onOutput()` call. Fires immediately when text matches any `IDLE_PATTERNS` regex. `dispose()` prevents spurious fires after phase completion.

**DeferredTestWriter** (`src/reporting/deferred-test-writer.ts`): Append-only JSONL writer. Creates directory on first write. Wraps all I/O in try/catch — errors logged via pino and swallowed so a disk failure never crashes a phase.

## Test Results

```
11 tests passed across 2 test files
- idle-detector.test.ts: 7 tests (5 IdleDetector + 2 DeferredTestEntrySchema)
- deferred-test-writer.test.ts: 4 tests
```

## Deviations from Plan

None - plan executed exactly as written.

## Threat Surface Scan

T-03-01 (Tampering — JSONL): `JSON.stringify` escapes special chars before write. Zod `safeParse` on read is deferred to ReportWriter (Plan 02).
T-03-02 (DoS — IdleDetector): Accepted per threat model — bounded by circuit breaker.

No new unplanned threat surface introduced.

## Known Stubs

None.

## Self-Check: PASSED

- src/state/schema.ts contains DeferredTestEntrySchema: FOUND
- src/execution/idle-detector.ts exists: FOUND
- src/reporting/deferred-test-writer.ts exists: FOUND
- Commit bf7992a: FOUND
- Commit b190ee4: FOUND
