---
phase: 03-orchestration-engine
plan: "02"
subsystem: deferred-test-pipeline
tags: [deferred-tests, reporting, stream-scanning, tdd]
dependency_graph:
  requires: [03-01]
  provides: [DeferredTestCapture, ReportWriter]
  affects: [RunOrchestrator]
tech_stack:
  added: []
  patterns: [constructor-injection, zod-safeParse-at-boundary, tdd-red-green]
key_files:
  created:
    - src/execution/deferred-test-capture.ts
    - src/execution/deferred-test-capture.test.ts
    - src/reporting/report-writer.ts
    - src/reporting/report-writer.test.ts
  modified: []
decisions:
  - "extractInstruction splits on sentence boundaries to capture only trigger sentence, not full output block"
  - "ReportWriter uses try/catch inside JSON.parse map to drop malformed JSONL lines silently"
metrics:
  duration: "13 minutes"
  completed_date: "2026-04-27"
  tasks_completed: 2
  files_created: 4
---

# Phase 03 Plan 02: Deferred Test Capture and Report Writer Summary

**One-liner:** DeferredTestCapture regex stream scanner + ReportWriter JSONL-to-Markdown generator completing the deferred test pipeline (capture -> persist -> report).

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | DeferredTestCapture with stream scanning and tests | d0bb654 | src/execution/deferred-test-capture.ts, src/execution/deferred-test-capture.test.ts |
| 2 | ReportWriter with JSONL reading and Markdown generation and tests | fbf69d8 | src/reporting/report-writer.ts, src/reporting/report-writer.test.ts |

## What Was Built

**DeferredTestCapture** (`src/execution/deferred-test-capture.ts`):
- Exports `TEST_CAPTURE_PATTERNS` (4 regex patterns: please-verify, test-this, manually-check, confirm-that)
- `scan(text, phase, gsdContext)` — detects trigger phrases, extracts the trigger sentence, writes `DeferredTestEntry` via injected `DeferredTestWriter`
- Error swallowing: writer failures are logged at error level, never rethrown (captures never crash a phase)
- Constructor injection pattern matches `PhaseExecutor` DI conventions

**ReportWriter** (`src/reporting/report-writer.ts`):
- `generate(runId, state, runDir)` reads `deferred-tests.jsonl`, validates each line via `DeferredTestEntrySchema.safeParse`, drops invalid lines silently
- Deduplicates by `instruction.toLowerCase().trim()` within each phase
- Sequential numbering across all phases (counter never resets per phase)
- Renders Markdown with `## Phase Status` table (from RunState) and `## Deferred Tests` grouped by phase
- Missing JSONL handled via `.catch(() => "")` — produces "No deferred tests captured." section
- Writes `REPORT.md` to `runDir`, returns path

## Test Results

- Task 1: 7/7 tests pass
- Task 2: 6/6 tests pass
- Full suite: 71/71 tests pass, no regressions

## Deviations from Plan

None — plan executed exactly as written.

## Threat Surface Scan

T-03-03 mitigated: `DeferredTestEntrySchema.safeParse` on each JSONL line — invalid entries dropped.
T-03-04 mitigated: Captured text written to local JSONL only; never logged at info level; never sent to MCP stdout.

No new threat surface beyond the plan's threat model.

## Known Stubs

None.

## Self-Check: PASSED

- src/execution/deferred-test-capture.ts — FOUND
- src/execution/deferred-test-capture.test.ts — FOUND
- src/reporting/report-writer.ts — FOUND
- src/reporting/report-writer.test.ts — FOUND
- Commit d0bb654 — FOUND
- Commit fbf69d8 — FOUND
