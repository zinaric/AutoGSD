# Phase 3: Orchestration Engine - Context

**Gathered:** 2026-04-27
**Status:** Ready for planning

<domain>
## Phase Boundary

The engine can drive a full multi-phase GSD project end-to-end without user input — reading phases from ROADMAP.md, detecting idle states, collecting deferred tests, and generating a final report.

</domain>

<decisions>
## Implementation Decisions

### Idle Detection & Auto-Continue
- Idle detection uses timeout + output pattern match — monitor subagent stderr/stdout for stall patterns ("waiting for", "please confirm") alongside wall-clock timeout (EXEC-03)
- Default idle timeout is 30 seconds, configurable via run config
- Trigger patterns: "please verify", "test this", "manually check", "confirm that" — exact set from success criteria, plus "waiting for input"
- On auto-continue, send "continue" text as the simplest signal that mimics user confirmation

### Deferred Test Capture
- JSONL storage at `.autogsd/runs/{runId}/deferred-tests.jsonl` — co-located with run state, one file per run
- Each entry includes: phase, instruction, timestamp, gsdContext — exact fields from TEST-02
- Real-time stream intercept — capture as subagent output flows through, before it's discarded (TEST-03)
- Capture generously, deduplicate in final report — better to over-capture than miss real test instructions

### Final Report & Selective Re-run
- Final report as Markdown at `.autogsd/runs/{runId}/REPORT.md` — grouped by phase, numbered sequentially (TEST-04)
- Selective re-run supports both explicit `--phases 2,4` flag AND auto-detect failed phases when no flag given (EXEC-06)
- Previously complete phases are skipped entirely on re-run — trust prior completion
- Report includes both phase status table and deferred tests section for a complete picture

### Claude's Discretion
- Internal implementation details (function signatures, module boundaries, error handling) are at Claude's discretion
- Use existing codebase patterns from Phase 1 & 2 (Zod schemas, atomic state writes, pino logging)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/execution/orchestrator.ts` — RunOrchestrator with findNextIncompletePhase
- `src/execution/phase-executor.ts` — PhaseExecutor for individual phase runs
- `src/execution/circuit-breaker.ts` — Circuit breaker for safety caps
- `src/state/manager.ts` — StateManager with atomic write-then-rename persistence
- `src/state/schema.ts` — RunStateSchema, PhaseStateSchema with Zod validation
- `src/artifacts/reader.ts` — GSD artifact reader (ROADMAP, STATE, REQUIREMENTS)
- `src/artifacts/phases.ts` — Phase discovery from ROADMAP.md

### Established Patterns
- Zod schemas for all data structures (state, artifacts, summaries)
- Atomic file writes via write-then-rename (StateManager)
- Pino logger to stderr (never stdout — stdio MCP constraint)
- Vitest for all unit tests, co-located `*.test.ts` files
- ESM modules with `.js` import extensions

### Integration Points
- RunOrchestrator needs idle detection and deferred test capture wired in
- PhaseExecutor needs stream interception for pattern matching
- StateManager already supports phase status transitions (pending → running → complete/failed)
- Circuit breaker provides max-continues and timeout enforcement

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches using existing codebase patterns.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>
