# Roadmap: AutoGSD

## Overview

AutoGSD is built in four phases that strictly follow the architecture's layer dependency graph. Foundation comes first (MCP shell, state store, artifact reader), then safety and subagent isolation, then the orchestration engine that wires it all together, and finally full delivery of all MCP tools and the Claude Code skill. Each phase produces a testable, runnable increment — nothing ships without its layer being validated first.

v1.1 adds a single documentation phase: a full GitHub README that showcases the project.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

**v1.0 — Core Engine (Complete)**

- [x] **Phase 1: Foundation** - MCP scaffold, atomic state store, GSD artifact reader (completed 2026-04-26)
- [x] **Phase 2: Safety & Isolation** - Phase state machine, dual safety caps, subagent dispatch (completed)
- [x] **Phase 3: Orchestration Engine** - Full execution loop, idle detection, deferred test collection (completed 2026-04-27)
- [x] **Phase 4: Delivery** - All MCP tools wired, Claude Code skill, dry-run, autonomy config (completed 2026-04-27)

**v1.1 — GitHub README**

- [x] **Phase 5: GitHub README** - Full showcase README.md covering branding, features, architecture, usage, and community (completed 2026-05-01)

## Phase Details

### Phase 1: Foundation
**Goal**: A working MCP server with atomic state persistence and validated GSD artifact reading exists, forming the base all other layers build on
**Depends on**: Nothing (first phase)
**Requirements**: STATE-01, STATE-02, STATE-03, STATE-04, EXEC-04, EXEC-05, DLVR-05
**Success Criteria** (what must be TRUE):
  1. MCP server starts via stdio and responds to JSON-RPC tool calls with a run ID immediately (fire-and-poll shape proven)
  2. State files write atomically (write-to-temp then rename) and a re-invocation after a simulated crash resumes from the correct incomplete phase
  3. Artifact reader parses ROADMAP.md, STATE.md, and REQUIREMENTS.md and aborts with a clear error on schema violation rather than silently misrouting
  4. `console.log` is banned by ESLint; all output goes to stderr or pino log file — running the server produces no stdout noise
  5. `tsup` build pipeline produces CJS+ESM output in strict TypeScript 5.5 mode with zero type errors
**Plans:** 4/4 plans complete
Plans:
- [x] 01-01-PLAN.md — Project scaffold, build toolchain, MCP server entry point with stdio transport
- [x] 01-02-PLAN.md — Atomic state persistence (Zod schemas, StateManager, TDD)
- [x] 01-03-PLAN.md — GSD artifact reader and phase extraction parser (TDD)
- [x] 01-04-PLAN.md — Wire MCP tools and smoke test proving fire-and-poll shape

### Phase 2: Safety & Isolation
**Goal**: No subagent can run unchecked — phase state machine, dual safety caps, and per-phase context isolation are all enforced before any real API call is made
**Depends on**: Phase 1
**Requirements**: SAFE-01, SAFE-02, SAFE-03, SAFE-04, SAFE-05, ISOL-01, ISOL-02, ISOL-03
**Success Criteria** (what must be TRUE):
  1. A phase exceeding 30-minute wall-time is aborted and its state transitions to FAILED with a diagnostic message
  2. A phase that sends 5 consecutive continues is aborted; the circuit breaker fires on repeated identical subagent calls
  3. A non-recoverable subagent error halts the entire run and surfaces the diagnostic (no silent swallowing)
  4. Each phase's subagent receives only a scoped prompt — raw transcript never re-enters the orchestrator; only the structured summary object (phase, status, deferred_tests, errors, summary text) returns
  5. Phase state transitions (PENDING → RUNNING → DONE/FAILED) are written atomically and survive a process kill mid-transition
**Plans:** 3/3 plans complete
Plans:
- [x] 02-01-PLAN.md — Schemas, error classes, and circuit breaker (foundation types)
- [x] 02-02-PLAN.md — PhaseExecutor with safety caps and context isolation
- [x] 02-03-PLAN.md — RunOrchestrator and findNextIncompletePhase fix

### Phase 3: Orchestration Engine
**Goal**: The engine can drive a full multi-phase GSD project end-to-end without user input — reading phases from ROADMAP.md, detecting idle states, collecting deferred tests, and generating a final report
**Depends on**: Phase 2
**Requirements**: EXEC-01, EXEC-02, EXEC-03, EXEC-06, TEST-01, TEST-02, TEST-03, TEST-04
**Success Criteria** (what must be TRUE):
  1. Given a planned GSD project, the engine reads all phases from ROADMAP.md and executes them sequentially without any manual prompting
  2. When a subagent stalls waiting for input, idle detection (timeout + pattern match) triggers an auto-continue within the configured window
  3. Phrases matching "please verify", "test this", "manually check", and "confirm that" are captured to a JSONL file with phase, instruction, timestamp, and GSD context — never surfaced mid-run
  4. After all phases complete, the final report groups deferred tests by phase, numbered sequentially, and presents them in one block
  5. Selective re-run executes only failed or specified phases without re-running earlier clean phases
**Plans:** 3/3 plans complete
Plans:
- [x] 03-01-PLAN.md — Schemas, IdleDetector, and DeferredTestWriter (foundation modules)
- [x] 03-02-PLAN.md — DeferredTestCapture and ReportWriter (capture + report pipeline)
- [x] 03-03-PLAN.md — Wire into PhaseExecutor and RunOrchestrator (selective re-run + report)

### Phase 4: Delivery
**Goal**: All MCP tools are fully wired to the orchestration engine, the Claude Code skill provides the user-facing interface, and differentiators (dry-run, autonomy config) are operational
**Depends on**: Phase 3
**Requirements**: DLVR-01, DLVR-02, DLVR-03, DLVR-04, DLVR-06, AUTO-01, AUTO-02, AUTO-03
**Success Criteria** (what must be TRUE):
  1. Calling `run-full-lifecycle` MCP tool on a project idea initiates the full GSD lifecycle (init -> plan -> execute all phases -> report) and returns a run ID immediately
  2. Calling `run-phase` targets a specific phase on an already-planned project; calling `get-run-status` returns current run progress
  3. Dry-run mode previews which phases would execute and which GSD decision points would be auto-selected, without making any API calls or state changes
  4. Default autonomy is full autopilot; gated mode pauses between phases and presents a phase summary before proceeding; user can switch modes via the skill
  5. An end-to-end integration test against a real GSD project passes all 6 validation checks from the original spec
**Plans:** 3/3 plans complete
Plans:
- [x] 04-01-PLAN.md — Wire MCP tools (run-full-lifecycle, run-phase, get-run-status, dry-run) to orchestration engine
- [x] 04-02-PLAN.md — Autonomy configuration (full/gated/manual modes) in RunOrchestrator
- [x] 04-03-PLAN.md — Claude Code skill (SKILL.md) and integration tests for all 6 spec checks

### Phase 5: GitHub README
**Goal**: A complete README.md exists in the repo root that allows any developer to understand, install, configure, and contribute to AutoGSD without external context
**Depends on**: Phase 4
**Requirements**: BRAND-01, BRAND-02, FEAT-01, FEAT-02, ARCH-01, ARCH-02, USE-01, USE-02, USE-03, COMM-01, COMM-02, COMM-03
**Success Criteria** (what must be TRUE):
  1. A visitor landing on the GitHub repo page immediately sees the project name, tagline, and badge row (license, build status, version) above the fold
  2. A developer can read the features section and understand the zero-prompt autonomous execution value proposition without reading source code
  3. A developer can follow the installation and setup instructions to get AutoGSD running from scratch, and can run both full-lifecycle and single-phase modes using the usage examples
  4. The architecture section explains the MCP server + skill + subagent model with a component diagram or structured breakdown clear enough that a new contributor understands how the layers interact
  5. A new contributor can find the contributing section, understand the dev setup, and know the PR process and project license
**Plans:** 1/1 plans complete
Plans:
- [x] 05-01-PLAN.md — Create LICENSE file and full README.md (branding, features, architecture, usage, config, contributing)
