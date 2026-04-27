# Phase 4: Delivery - Context

**Gathered:** 2026-04-27
**Status:** Ready for planning

<domain>
## Phase Boundary

All MCP tools are fully wired to the orchestration engine, the Claude Code skill provides the user-facing interface, and differentiators (dry-run, autonomy config) are operational.

</domain>

<decisions>
## Implementation Decisions

### MCP Tool Design
- `run-full-lifecycle` input schema: `{ projectPath: string, idea?: string }` — minimal, matches DLVR-01
- `run-phase` input schema: `{ projectPath: string, phase: number, rerunFailed?: boolean }` — covers DLVR-02 + EXEC-06
- `get-run-status` return shape: `{ runId, status, currentPhase, completedPhases[], deferredTests[] }` — per DLVR-03
- Error responses throw McpError with structured code + message — MCP SDK convention

### Dry-Run & Autonomy
- Dry-run reads state + ROADMAP, returns preview JSON without any writes or API calls (DLVR-06)
- Autonomy mode via `autonomyMode` field in run config: "full" (default) or "gated" (AUTO-01/02)
- Gated mode pauses between phases — shows phase summary, waits for continue signal (AUTO-02)

### Skill & Integration Test
- Single SKILL.md command entry point invoking MCP tools, with mode flags (DLVR-04)
- Integration test via Vitest with mocked Agent SDK, validates all 6 spec checks (DLVR-06)
- The 6 validation checks = 5 success criteria + full test suite pass

### Claude's Discretion
- Internal implementation details (function signatures, module boundaries, error handling) are at Claude's discretion
- Use existing codebase patterns from Phases 1-3 (Zod schemas, atomic state writes, pino logging, MCP SDK patterns)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/server.ts` — MCP server with existing tool registration pattern
- `src/execution/orchestrator.ts` — RunOrchestrator with full lifecycle loop and selective re-run
- `src/execution/phase-executor.ts` — PhaseExecutor with idle detection and deferred test capture
- `src/state/manager.ts` — StateManager for run state persistence
- `src/artifacts/reader.ts` — GSD artifact reader for ROADMAP/STATE/REQUIREMENTS
- `src/reporting/report-writer.ts` — ReportWriter for final Markdown report

### Established Patterns
- MCP tool registration via `server.tool()` with Zod input schemas
- Zod schemas for all data structures
- Pino logger to stderr (never stdout)
- Vitest for testing with co-located test files

### Integration Points
- `src/server.ts` — register new MCP tools here
- RunOrchestrator.run() — entry point for full lifecycle and phase execution
- StateManager — read/write run state for get-run-status
- SKILL.md — new file at project root or .claude/skills/

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches using existing codebase patterns.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>
