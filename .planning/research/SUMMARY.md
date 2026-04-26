# Project Research Summary

**Project:** AutoGSD — Autonomous GSD Execution Engine
**Domain:** MCP Server + AI Workflow Orchestrator (Claude Code skill)
**Researched:** 2026-04-26
**Confidence:** HIGH

## Executive Summary

AutoGSD is a production MCP server that autonomously drives multi-phase AI workflows by orchestrating Claude subagents through the full GSD lifecycle. The recommended architecture is a layered state machine: an MCP Server Core exposes tools (`run_full_lifecycle`, `run_phase`, `get_status`), delegates to an Orchestration Engine that drives a phase state machine, and dispatches fresh Claude Agent SDK subagents per phase — each with a scoped context window that prevents cross-phase contamination. State is persisted to JSON after every phase transition for crash-safe resume. The Claude Code skill is a thin wrapper that invokes these MCP tools.

The most critical design constraint is that the MCP transport timeout (60s default) will kill long-running phases if the tool blocks synchronously. The tool must return a run ID immediately and expose a poll endpoint — this is a foundational API design decision that must be made in Phase 1 before any execution logic is built. A second non-negotiable: all logging must go to stderr or a file, never stdout, because MCP owns stdout as its JSON-RPC transport channel.

The primary risk is autonomous runaway cost: a stuck subagent with no hard caps burned $12,739 in one documented production incident. Safety caps (max 5 consecutive continues, 30-minute phase wall-time, circuit breaker on repeated identical tool calls) must be implemented before any real subagent execution is wired up. The second risk is GSD artifact schema drift — the parser must validate on read and abort clearly rather than silently misrouting phases.

## Key Findings

### Recommended Stack

The stack centers on three official SDKs: `@modelcontextprotocol/sdk` v1.29 for the MCP server layer (v2 is pre-alpha — avoid), `@anthropic-ai/claude-agent-sdk` v0.2.119 for subagent dispatch (renamed from `claude-code-sdk` in September 2025), and `zod` v4.3.6 for tool input validation and subagent output schema enforcement. TypeScript 5.5 with `tsup` for bundling and `tsx` for dev execution. Node.js 22+ is required for ESM maturity; Bun is skipped due to rough Windows support. Transport is stdio for v1 — Streamable HTTP only for future multi-client scenarios; SSE is deprecated as of MCP spec 2025-03-26 and must not be used.

**Core technologies:**
- `@modelcontextprotocol/sdk` v1.29: MCP server runtime — official stable line, v2 is pre-alpha
- `@anthropic-ai/claude-agent-sdk` v0.2.119: subagent dispatch — bundles 14+ Claude Code tools, context isolation built-in
- `zod` v4.3.6: schema validation — 14x faster than v3, MCP community standard
- `pino` v9: structured logging — must log to stderr, never stdout (MCP transport constraint)
- `tsup` v8: bundling — CJS+ESM output, esbuild-backed, used by MCP SDK itself
- Node.js `fs/promises` (built-in): state persistence — JSON files match GSD tooling conventions

### Expected Features

**Must have (table stakes):**
- State persistence + idempotent resume — foundational; everything else depends on it; crashes during 30-90 min runs are expected
- Per-phase subagent isolation — correctness requirement; context bleed corrupts outputs
- Safety caps (wall-time + continue limit) — required before any autonomous run; runaway risk is real
- Idle detection + auto-continue — GSD subagents stall on user input prompts; autopilot must unblock them
- Deferred user-testing collection + final report — captures "please verify X" items mid-run; surfaces them at the end
- Auto-selection at GSD decision points — parse GSD option prompts; select recommended path without user input
- MCP tool interface + Claude Code skill — delivery vehicle (`run_full_lifecycle`, `run_phase`, `get_status`, `get_report`)

**Should have (differentiators):**
- GSD artifact awareness (native ROADMAP.md / STATE.md parsing) — no config needed for GSD users
- Phase summary accumulation — main agent stores only summaries; prevents context window exhaustion
- Run replay / dry-run mode — shows what would run before committing; trust-building for new users
- Selective phase re-run — re-execute only failed phases; state file tracks per-phase pass/fail
- Configurable autonomy level — spectrum from full autopilot to gated per-phase confirmation

**Defer (v2+):**
- Cross-run diff report — compare two run outputs; high complexity, low early demand
- Multi-project parallel execution — resource contention; queue support is v2
- GUI / web dashboard — target user lives in CLI; scope creep

### Architecture Approach

The architecture follows a strict 5-layer dependency graph: State Store and Artifact Reader at Layer 0 (no deps), Phase State Machine / Safety Monitor / Deferred Test Collector at Layer 1, Subagent Dispatcher / Idle Detector at Layer 2, Orchestration Engine / Report Generator at Layer 3, MCP Server Core at Layer 4, and Claude Code Skill at Layer 5. This order is the build order — each layer must be tested before the next is added. The key invariant is that subagents return only a structured summary object to the orchestrator; full transcripts never re-enter parent context.

**Major components:**
1. **MCP Server Core** — accepts JSON-RPC tool calls, routes to Orchestration Engine, returns run ID immediately (fire-and-poll)
2. **Orchestration Engine** — drives Phase State Machine, enforces safety caps, dispatches subagents, collects deferred tests
3. **Phase State Machine** — PENDING → RUNNING → DONE/FAILED transitions persisted atomically to JSON after each state change
4. **Subagent Dispatcher** — constructs per-phase prompts, spawns Claude Agent SDK calls, collects structured summary only
5. **Artifact Reader** — read-only adapter for ROADMAP.md, STATE.md, REQUIREMENTS.md; validates schema on read
6. **State Store** — atomic JSON writes (write-to-temp, rename); enables crash-safe idempotent resume
7. **Deferred Test Collector** — regex-scans subagent output for verify/test markers; appends to .jsonl
8. **Claude Code Skill** — thin slash-command wrapper invoking MCP tools; formats output for terminal

### Critical Pitfalls

1. **stdout pollution breaks MCP transport** — ban `console.log` via ESLint `no-console`; all logs go to stderr or file via pino
2. **Runaway loop burns budget** — dual hard caps: max 5 consecutive continues + 30-min wall-time per phase + circuit breaker on repeated identical tool calls
3. **MCP transport timeout on long phases** — tool must return run ID immediately (fire-and-poll); never block a single MCP request for full phase duration
4. **Non-idempotent state writes corrupt resume** — atomic write pattern: write to temp file, then rename; include monotonic sequence counter
5. **Operator context overload degrades quality** — subagents return only structured summary (status, phase, deferred_tests_count, artifacts_written, error); full transcripts never re-enter parent context
6. **GSD artifact schema drift** — validate ROADMAP.md / STATE.md schema on every read; abort with clear error rather than silently misrouting

## Implications for Roadmap

Based on research, the architecture's own layer dependency graph dictates build order. Each phase maps to one or two architecture layers and must ship with tests before the next phase begins.

### Phase 1: Foundation — MCP Scaffold + State Store + Artifact Reader
**Rationale:** Layers 0 and the MCP shell must exist before any execution logic; pitfalls P1, P3, P6, P7, P10 all strike here and must be resolved at the scaffold level before real logic is added.
**Delivers:** Working MCP server (fire-and-poll API), atomic JSON state store, GSD artifact reader with schema validation, ESLint no-console rule enforced, tsup build pipeline, TypeScript strict mode.
**Addresses:** MCP tool interface (delivery vehicle), GSD artifact awareness.
**Avoids:** stdout pollution (P1), SSE deprecation (P6), throw-vs-isError (P7), ESM build failures (P10), transport timeout (P3 — API shape set here).

### Phase 2: Phase State Machine + Safety Caps + Subagent Dispatch
**Rationale:** Layers 1 and 2 — the safety and isolation layer must be complete before any subagent is spawned with real API calls. Safety caps are non-negotiable before real execution.
**Delivers:** Phase State Machine (PENDING/RUNNING/DONE/FAILED), dual safety caps (continue count + wall-time), circuit breaker, Subagent Dispatcher with structured summary returns, per-phase context isolation.
**Uses:** `@anthropic-ai/claude-agent-sdk` v0.2.119, Zod v4 for handoff schema.
**Implements:** Layers 1-2 of architecture; idempotent state writes (P4); subagent isolation (P5, P11, P12).
**Avoids:** Runaway loop (P2), operator context overload (P5), non-idempotent writes (P4).

### Phase 3: Orchestration Engine + Idle Detection + Deferred Test Collection
**Rationale:** Layer 3 — full engine composes all prior layers; idle detection and deferred test capture are the remaining table-stakes features needed for truly hands-free operation.
**Delivers:** Full orchestration loop (reads ROADMAP.md phases, dispatches subagents sequentially, resumes from state), idle detector (timeout + pattern match), deferred test JSONL collector, Report Generator.
**Addresses:** Idle detection + auto-continue, deferred user-testing collection, final verification report, auto-selection at GSD decision points.
**Avoids:** Idle detection misfires (P13), deferred test false negatives (P9).

### Phase 4: Full Lifecycle Integration + Claude Code Skill
**Rationale:** Layer 4-5 — end-to-end wiring of MCP tools to Orchestration Engine, plus the user-facing skill. Integration testing with real GSD artifacts is the validation gate.
**Delivers:** `run_full_lifecycle`, `run_phase`, `get_status`, `get_report` MCP tools fully wired; Claude Code skill with slash commands; end-to-end integration test on a real GSD project.
**Addresses:** Full lifecycle execution, phase execution mode, MCP tool interface, Claude Code skill.

### Phase 5: Differentiators — Run Replay, Selective Re-Run, Autonomy Config
**Rationale:** Table stakes are complete in Phases 1-4; Phase 5 adds the differentiators that raise trust and usability. State infrastructure from Phase 2 already supports selective re-run.
**Delivers:** Dry-run / replay mode, selective phase re-run (using existing state pass/fail tracking), configurable autonomy level (gated per-phase confirmation threshold).
**Addresses:** Run replay / dry-run, selective phase re-run, configurable autonomy level.

### Phase Ordering Rationale

- **Foundation first:** MCP transport shape (fire-and-poll) and stdout discipline must be established before any logic is added — retrofitting is expensive.
- **Safety before execution:** Safety caps are wired before subagents are spawned with real API calls; this is non-negotiable given the $12k runaway incident documented in research.
- **Layers build strictly upward:** Architecture defines a clean DAG; violating this order creates circular dependencies in state management.
- **Differentiators last:** All table-stakes features land in Phases 1-4; Phase 5 adds value on top of a correct, safe foundation rather than trading off correctness for polish.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 2:** Claude Agent SDK subagent spawning patterns — SDK is new (v0.2.119, published 2 days ago); behavior with long-running tool calls and structured output may need validation against actual SDK behavior.
- **Phase 3:** GSD idle state fingerprinting — exact patterns that GSD subagents emit when waiting for input are not fully documented; needs empirical observation or GSD source review.

Phases with standard patterns (skip research-phase):
- **Phase 1:** MCP server scaffold is well-documented with official guides and production examples.
- **Phase 4:** MCP tool wiring follows standard SDK patterns covered in official docs.
- **Phase 5:** Dry-run and selective re-run are state machine extensions with no novel patterns required.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All packages verified on npm; versions confirmed; SDK rename verified |
| Features | HIGH | Multiple independent industry sources; patterns consistent across sources |
| Architecture | HIGH | Official MCP spec + Claude Agent SDK docs; layer dependency graph well-supported |
| Pitfalls | HIGH | P1/P2/P3/P4/P5 all have documented production incidents or official warnings |

**Overall confidence:** HIGH

### Gaps to Address

- **Claude Agent SDK structured output behavior:** SDK is very new (v0.2.119). Verify that structured summary returns from subagents work as expected before committing to the handoff schema in Phase 2.
- **GSD idle state patterns:** The exact output phrases that GSD emits when stalling for user input are inferred from general Claude Code behavior, not GSD-specific docs. Empirically verify during Phase 3 idle detector tuning.
- **MCP poll timeout behavior per client:** The fire-and-poll design assumes the MCP client supports long-poll or repeated `get_status` calls without reconnect overhead. Validate against Claude Code's actual MCP client behavior in Phase 4 integration testing.
- **Multi-run state isolation:** Research assumes single-project-at-a-time. If two AutoGSD runs are ever started against the same project directory, state file naming convention must prevent collision. Address in Phase 1 state store design (run ID in filename is sufficient).

## Sources

### Primary (HIGH confidence)
- [@modelcontextprotocol/sdk npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk) — version, transport options
- [MCP TypeScript SDK GitHub](https://github.com/modelcontextprotocol/typescript-sdk) — build patterns
- [@anthropic-ai/claude-agent-sdk npm](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) — version, rename from claude-code-sdk
- [Claude Agent SDK: Subagents](https://platform.claude.com/docs/en/agent-sdk/subagents) — isolation model, handoff patterns
- [MCP Architecture spec](https://modelcontextprotocol.io/specification/2025-06-18/architecture) — transport, tool schema
- [Zod v4 release notes](https://zod.dev/v4) — version, performance claims
- [Nearform: Implementing MCP Tips and Pitfalls](https://nearform.com/digital-community/implementing-model-context-protocol-mcp-tips-tricks-and-pitfalls/) — stdout pitfall
- [MCPcat: Fix MCP Error -32001](https://mcpcat.io/guides/fixing-mcp-error-32001-request-timeout/) — transport timeout pitfall

### Secondary (MEDIUM confidence)
- [MCP Server Architecture: State Management — Zeo](https://zeo.org/resources/blog/mcp-server-architecture-state-management-security-tool-orchestration) — state patterns
- [Multi-agent Workflows Often Fail — GitHub Blog](https://github.blog/ai-and-ml/generative-ai/multi-agent-workflows-often-fail-heres-how-to-engineer-ones-that-dont/) — runaway loop incident, isolation patterns
- [State Persistence Strategies for Long-Running AI Agents — Indium](https://www.indium.tech/blog/7-state-persistence-strategies-ai-agents-2026/) — atomic write patterns
- [AI Agents Orchestration 2026 — Ranksquire](https://ranksquire.com/2026/04/21/ai-agents-orchestration-2026/) — feature landscape
- [Five levels of AI coding agent autonomy — Swarmia](https://www.swarmia.com/blog/five-levels-ai-agent-autonomy/) — autonomy spectrum features

### Tertiary (LOW confidence)
- [Advancing Multi-Agent Systems Through MCP — arxiv](https://arxiv.org/abs/2504.21030) — orchestration patterns; academic, needs validation against SDK behavior

---
*Research completed: 2026-04-26*
*Ready for roadmap: yes*
