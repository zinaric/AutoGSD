# Architecture Patterns

**Domain:** MCP server orchestrating multi-phase AI workflows (AutoGSD)
**Researched:** 2026-04-26

## Recommended Architecture

```
┌─────────────────────────────────────────────────────┐
│                  MCP Client Layer                   │
│  Claude Code Skill (SKILL.md / slash commands)      │
└───────────────────┬─────────────────────────────────┘
                    │ MCP JSON-RPC (stdio/HTTP)
┌───────────────────▼─────────────────────────────────┐
│                 MCP Server Core                     │
│  Tool Registry  │  Request Router  │  Session Mgr   │
└──┬──────────────┴──────────────────┴──────────────┬─┘
   │                                                │
┌──▼──────────────────────┐      ┌──────────────────▼──┐
│   Orchestration Engine  │      │   State Store        │
│  - Phase State Machine  │◄────►│  - run-state.json    │
│  - Subagent Dispatcher  │      │  - deferred-tests    │
│  - Idle/Loop Detector   │      │    .jsonl            │
│  - Safety Monitor       │      │  - phase-summaries   │
└──┬──────────────────────┘      └─────────────────────┘
   │
┌──▼──────────────────────────────────────────────────┐
│              Artifact Reader                        │
│  Reads GSD planning files (read-only):              │
│  ROADMAP.md  │  STATE.md  │  REQUIREMENTS.md        │
└──┬──────────────────────────────────────────────────┘
   │ spawn (Claude Agent SDK — Agent tool)
┌──▼──────────────────────────────────────────────────┐
│              Phase Subagents (ephemeral)             │
│  Fresh context window per phase                     │
│  Only final summary returns to orchestrator         │
└─────────────────────────────────────────────────────┘
```

## Component Boundaries

| Component | Responsibility | Communicates With |
|-----------|---------------|-------------------|
| **MCP Server Core** | Accepts tool calls, routes to engine, manages sessions | MCP Client (JSON-RPC), Orchestration Engine |
| **Tool Registry** | Declares `run_full_lifecycle`, `run_phase`, `get_status`, `get_report` tools with JSON schemas | MCP Server Core |
| **Orchestration Engine** | Drives the phase state machine, enforces safety caps, dispatches subagents | State Store, Artifact Reader, Phase Subagents |
| **Phase State Machine** | Tracks current phase, transitions (PENDING → RUNNING → DONE → FAILED), blocks progression until quality gates pass | Orchestration Engine, State Store |
| **Subagent Dispatcher** | Constructs per-phase prompts with file paths + decisions, spawns Agent tool calls, collects summaries | Orchestration Engine, Phase Subagents |
| **Safety Monitor** | Enforces max wall-time (30 min/phase), max consecutive continues (5), detects idle loops | Orchestration Engine |
| **Idle Detector** | Pattern-matches subagent output for stall signals; injects `continue` or escalates | Orchestration Engine |
| **Artifact Reader** | Reads ROADMAP.md, STATE.md, REQUIREMENTS.md; parses phase list, auto-selects GSD decision points | Orchestration Engine |
| **State Store** | Persists run state to JSON files; enables idempotent resume after crash | Orchestration Engine |
| **Deferred Test Collector** | Regex-scans subagent output for "please verify" / "test this" markers; appends to .jsonl | Orchestration Engine |
| **Report Generator** | At run end, reads deferred-tests.jsonl, groups by phase, formats final report | MCP Server Core (returns as tool result) |
| **Claude Code Skill** | User-facing slash commands; invokes MCP tools; formats output for terminal | MCP Server Core |

## Data Flow

### Full Lifecycle Run

```
User → /autogsd-run "idea"
  → Skill → MCP tool call: run_full_lifecycle(idea)
    → Orchestration Engine reads ROADMAP.md (or triggers GSD init first)
    → Phase State Machine loads phases list
    → For each phase:
        1. Artifact Reader snapshots current STATE.md
        2. Subagent Dispatcher spawns Phase Subagent with:
           - Phase name + requirements (from ROADMAP.md)
           - File paths to read
           - Auto-selected GSD decisions
           - Instruction: emit deferred-test markers, never prompt user
        3. Phase Subagent executes (isolated context), returns summary
        4. Deferred Test Collector scans summary, appends to .jsonl
        5. State Store writes phase DONE + summary
        6. Safety Monitor checks caps before next phase
    → Report Generator reads deferred-tests.jsonl
    → Tool result returns final report to Skill → user
```

### State Persistence (Idempotent Resume)

```
run-state.json shape:
{
  "runId": "uuid",
  "projectPath": "/abs/path",
  "phases": [
    { "name": "Phase 1", "status": "DONE", "summary": "...", "completedAt": "iso" },
    { "name": "Phase 2", "status": "RUNNING", "startedAt": "iso" },
    { "name": "Phase 3", "status": "PENDING" }
  ],
  "consecutiveContinues": 0,
  "deferredTestsFile": "/abs/path/.autogsd/deferred-tests.jsonl"
}
```

Resume: on `run_phase` or `run_full_lifecycle`, check run-state.json → skip DONE phases → resume from RUNNING/PENDING.

### Subagent Context Isolation Pattern

```
Parent Orchestrator:
  prompt = buildPhasePrompt({
    phase, requirements, filePaths, decisions, constraints
  })
  result = await claudeAgent.run({ prompt, allowedTools: [...] })
  summary = result.finalMessage  // only this re-enters parent context

Phase Subagent (ephemeral):
  - Full tool access scoped to this phase
  - Intermediate tool calls stay inside subagent
  - Emits deferred-test markers inline in output
  - Returns structured summary: { status, filesChanged, deferredTests[], notes }
```

## Patterns to Follow

### Pattern 1: State Machine with External Store

**What:** Phase transitions persisted to JSON, not held in memory.
**When:** Always — enables crash recovery and idempotent reruns.

```typescript
type PhaseStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED';

interface PhaseState {
  name: string;
  status: PhaseStatus;
  startedAt?: string;
  completedAt?: string;
  summary?: string;
  error?: string;
}
```

Transition guard: never move DONE → RUNNING. Skip DONE phases on resume.

### Pattern 2: Subagent-Per-Phase Isolation

**What:** Each phase gets a fresh Claude Agent SDK invocation with a purpose-built prompt.
**When:** Every phase execution — prevents context bleed between phases.

The only data channel from parent to subagent is the prompt string. Include all file paths, parsed requirements, and decisions directly in the prompt. The only channel back is the subagent's final message.

### Pattern 3: Deferred Test Collection via Marker Scanning

**What:** Regex scan subagent output for test-deferral markers; never surface them mid-run.
**When:** After every phase subagent completes.

```
Markers to match (case-insensitive):
  /please (verify|test|check|confirm)/i
  /manually test/i
  /user should (validate|verify)/i
```

Append each match to deferred-tests.jsonl with phase name + original context line.

### Pattern 4: Safety Cap Enforcement Before Each Dispatch

**What:** Check wall-time and consecutive-continue counters before spawning next subagent.
**When:** In the phase loop, before each dispatch.

```typescript
function checkSafetyCaps(state: RunState): SafetyResult {
  if (state.consecutiveContinues >= MAX_CONTINUES) return { halt: true, reason: 'max_continues' };
  if (elapsedMs(state.currentPhaseStart) > MAX_PHASE_MS) return { halt: true, reason: 'timeout' };
  return { halt: false };
}
```

### Pattern 5: Artifact Reader as Read-Only Adapter

**What:** All GSD artifact reads go through a single typed adapter that never writes.
**When:** Always — enforces the constraint that AutoGSD is a read-only consumer of GSD files.

Parsed output: structured `RoadmapPhase[]`, `CurrentState`, `Requirements` — not raw strings passed to subagents.

## Anti-Patterns to Avoid

### Anti-Pattern 1: Accumulating Phase Output in Orchestrator Context

**What:** Passing full subagent output (files read, tool calls) back to parent.
**Why bad:** Exhausts orchestrator context window by phase 3-4.
**Instead:** Subagent returns a short structured summary only. Parent stores summary in State Store, not in-context.

### Anti-Pattern 2: In-Memory State Only

**What:** Tracking phase progress in a runtime variable without persisting.
**Why bad:** Any crash or timeout loses all progress — user must restart from scratch.
**Instead:** Write state to JSON after every phase transition.

### Anti-Pattern 3: Polling GSD Artifacts in a Tight Loop

**What:** Repeatedly reading STATE.md to detect phase completion.
**Why bad:** Creates busy-wait; misses that subagents drive the work, not a file watcher.
**Instead:** Subagents are synchronous from the dispatcher's perspective — await result, then transition.

### Anti-Pattern 4: Surfacing Errors as Mid-Run Prompts

**What:** Asking user "phase failed, continue?" during execution.
**Why bad:** Violates the zero-prompt guarantee.
**Instead:** On failure, write FAILED to state, collect error, continue to next phase if non-critical — surface everything in final report.

## Build Order (Component Dependencies)

```
Layer 0 (no deps):
  State Store (JSON read/write)
  Artifact Reader (GSD file parser)

Layer 1 (depends on Layer 0):
  Phase State Machine (uses State Store)
  Safety Monitor (uses State Store for cap counters)
  Deferred Test Collector (appends to State Store files)

Layer 2 (depends on Layer 1):
  Subagent Dispatcher (uses State Machine + Safety Monitor)
  Idle Detector (wraps Subagent Dispatcher output)

Layer 3 (depends on Layer 2):
  Orchestration Engine (composes all Layer 0-2 components)
  Report Generator (reads State Store deferred-tests.jsonl)

Layer 4 (depends on Layer 3):
  MCP Server Core (wraps Orchestration Engine as MCP tools)

Layer 5 (depends on Layer 4):
  Claude Code Skill (invokes MCP tools, formats user output)
```

**Implication for roadmap phases:**
- Phase 1 should deliver Layer 0 + Layer 1 with tests
- Phase 2 delivers Layer 2 (subagent dispatch) — first real integration point
- Phase 3 delivers Layer 3 (full engine + report)
- Phase 4 wraps in MCP server
- Phase 5 adds the skill and end-to-end validation

## Scalability Considerations

| Concern | v1 (1 project at a time) | Future |
|---------|--------------------------|--------|
| State store | Flat JSON files per project | SQLite or embedded DB |
| Subagent concurrency | Sequential per phase | Parallel independent phases |
| Context per subagent | Full Claude context window | Summarize-then-dispatch chain |
| Resume granularity | Per-phase | Per-tool-call within phase |

## Sources

- [MCP Architecture — modelcontextprotocol.io](https://modelcontextprotocol.io/specification/2025-06-18/architecture) — HIGH confidence
- [Claude Agent SDK: Subagents](https://platform.claude.com/docs/en/agent-sdk/subagents) — HIGH confidence
- [Claude Code Subagents — InfoQ](https://www.infoq.com/news/2025/08/claude-code-subagents/) — MEDIUM confidence
- [MCP Server Architecture: State Management — Zeo](https://zeo.org/resources/blog/mcp-server-architecture-state-management-security-tool-orchestration) — MEDIUM confidence
- [MCP Agent Orchestration: Chaining and Handoffs](https://www.getknit.dev/blog/advanced-mcp-agent-orchestration-chaining-and-handoffs) — MEDIUM confidence
- [mcp-agent (lastmile-ai)](https://github.com/lastmile-ai/mcp-agent) — MEDIUM confidence
- [Advancing Multi-Agent Systems Through MCP — arxiv](https://arxiv.org/abs/2504.21030) — MEDIUM confidence
