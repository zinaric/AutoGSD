# Domain Pitfalls

**Domain:** MCP Server + AI Workflow Automation (autonomous Claude Code skill orchestration)
**Researched:** 2026-04-26

---

## Critical Pitfalls

Mistakes that cause rewrites, runaway cost, or data loss.

---

### Pitfall 1: stdout Pollution Corrupts the MCP JSON-RPC Stream

**What goes wrong:** Any `console.log()` call in the MCP server writes to stdout. MCP uses stdout as its transport channel. Mixing log output into the stream produces malformed JSON-RPC and silently breaks the client connection.

**Why it happens:** Developers default to `console.log` for debugging and forget MCP owns stdout.

**Consequences:** Client receives parse errors or silently drops the connection; debugging is extremely difficult because the tool appears to "do nothing."

**Prevention:** Ban `console.log` via ESLint rule (`no-console`). Use `console.error` for all diagnostics. Add a linting step before any server run.

**Detection:** Client JSON-RPC parse errors in logs; tool calls that never return a response.

**Phase:** Foundation / MCP server scaffold (Phase 1).

---

### Pitfall 2: Runaway Loop Burns Budget and Time

**What goes wrong:** A continue-retry loop with no hard cap runs indefinitely. One documented production case burned $12,739 in API costs over 4 hours from an infinite retry loop.

**Why it happens:** The "keep going until done" instruction is literally followed. A stuck subagent retries the same failing step forever.

**Consequences:** Budget exhaustion, wall-time violations, no output delivered.

**Prevention:** Enforce two independent caps: (a) max consecutive continues (hard cap = 5), (b) max wall-time per phase (hard cap = 30 min). Implement a circuit breaker: if the last N tool calls are identical, abort the phase with an error state.

**Detection:** Phase duration exceeding 10 minutes without new output; identical tool call signatures repeating.

**Phase:** Safety caps implementation (Phase 2).

---

### Pitfall 3: MCP Transport Timeout Kills Long-Running Phases

**What goes wrong:** MCP clients enforce a 60-second per-request timeout by default. Long subagent phases that run silently for several minutes trigger timeout errors (`-32001`) on the client side, while the subagent continues running unaware.

**Why it happens:** Phase execution is delegated to a subagent that takes longer than the MCP request window. The connection goes idle and the transport drops it.

**Consequences:** The client reports failure even though work may have completed. State is ambiguous — was the phase done or not?

**Prevention:** Design the MCP tool to return immediately with a run ID (fire-and-poll pattern). Expose a separate `poll_phase_status` tool that the client calls to check progress. Never block a single MCP request for the full phase duration.

**Detection:** MCP error -32001 in client logs during phase runs; connection resets after ~60 seconds.

**Phase:** MCP tool API design (Phase 1).

---

### Pitfall 4: Non-Idempotent State Writes Corrupt Resume

**What goes wrong:** A phase completes partially, the process crashes, and on resume the state file is half-written or has stale data from the previous attempt. The engine re-runs already-completed steps, producing duplicates or conflicts.

**Why it happens:** State is written in-place (overwrite) rather than as atomic checkpoint transitions.

**Consequences:** Duplicate commits, doubled work, corrupted JSONL deferred-test logs, orphaned phase artifacts.

**Prevention:** Write state atomically: write to a temp file, then rename (atomic on all major OS). Each phase write includes a monotonic `sequence` counter. On resume, read the last committed checkpoint and replay only from that point. Tool calls that have external side effects must be idempotent or guarded by a "already done" check in state.

**Detection:** Duplicate entries in deferred-test JSONL; duplicate git commits from re-run phases.

**Phase:** State persistence design (Phase 2).

---

### Pitfall 5: Operator Context Overload Degrades Quality

**What goes wrong:** The main orchestrator accumulates full subagent output (tool calls, intermediate results) in its own context. After several phases, the context window fills, quality degrades, and the orchestrator starts making poor routing decisions.

**Why it happens:** Subagent results are passed back verbatim rather than as structured summaries.

**Consequences:** Phase 4+ routing decisions become unreliable; the orchestrator loses track of earlier phase state; compaction discards critical phase metadata.

**Prevention:** Subagents return only a structured summary object (status, phase, deferred_tests_count, artifacts_written, error). Full transcripts stay in subagent files. The orchestrator never accumulates raw tool output.

**Detection:** Orchestrator makes contradictory decisions late in a run; context size grows linearly with phase count.

**Phase:** Subagent isolation design (Phase 2).

---

## Moderate Pitfalls

---

### Pitfall 6: SSE Transport Is Deprecated

**What goes wrong:** Building the MCP server on SSE transport. As of the 2025-11-25 MCP specification, SSE is deprecated. Future SDK versions may drop it.

**Prevention:** Use Streamable HTTP transport for new projects. Architect transport selection behind an abstraction so it can be swapped.

**Phase:** Foundation (Phase 1).

---

### Pitfall 7: Throwing Errors Instead of Returning `isError: true`

**What goes wrong:** Tool handlers `throw` on errors. The MCP client receives a protocol-level error rather than a structured tool error, causing the model to fail silently or retry without useful context.

**Prevention:** Catch all errors inside tool handlers. Return `{ isError: true, content: [{ type: "text", text: errorMessage }] }`. Reserve throws for unrecoverable server faults.

**Phase:** Foundation / tool implementation (Phase 1).

---

### Pitfall 8: GSD Artifact Schema Assumptions Break Silently

**What goes wrong:** The engine reads ROADMAP.md, STATE.md, and REQUIREMENTS.md with hardcoded field names or regex patterns. A GSD update changes a heading or adds a new section, and the parser silently misreads state.

**Prevention:** Validate artifact schema on read. If required fields are missing, abort with a clear error rather than proceeding with undefined data. Pin the GSD artifact format assumptions in a schema constants file, making breaking changes visible.

**Detection:** Phase dispatcher skips phases or executes them in wrong order; deferred test count is 0 when tests were expected.

**Phase:** GSD artifact reader (Phase 1–2).

---

### Pitfall 9: Deferred-Test Capture Has False Negatives

**What goes wrong:** The pattern matcher for "please verify" / "test this" phrases misses novel phrasings that GSD or subagents produce, causing user-testing items to be silently dropped from the final report.

**Prevention:** Build the capture pattern as a configurable list. Log every subagent output line that was evaluated but not matched (at debug level). Include a count of "lines scanned" in the phase summary so discrepancies are detectable.

**Phase:** Deferred test capture (Phase 3).

---

### Pitfall 10: TypeScript Module Resolution Breaks ESM Output

**What goes wrong:** TypeScript compiles cleanly but the output fails at runtime because import paths resolve incorrectly in ESM mode. The `moduleResolution: NodeNext` requirement in tsconfig is missed, or `.js` extensions are omitted from relative imports.

**Prevention:** Use `tsdown` or `tsup` for bundling. Set `moduleResolution: NodeNext` in tsconfig. Add a post-build smoke test that actually invokes the server binary.

**Phase:** Foundation / build setup (Phase 1).

---

## Minor Pitfalls

---

### Pitfall 11: Single General-Purpose Agent vs. Specialized Subagents

**What goes wrong:** A single fat subagent is given the entire phase prompt including all tools. It becomes unpredictable, and failures cascade through the entire phase.

**Prevention:** Scope each subagent to one phase. Assign only the tools it needs. Narrow scope = easier to tune and test.

---

### Pitfall 12: No Structured Action Schema Between Orchestrator and Subagents

**What goes wrong:** Subagents return free-form prose. The orchestrator tries to parse intent from natural language, making handoffs fragile.

**Prevention:** Define a typed handoff schema (JSON) for subagent output from day one. Enforce it with Zod in the orchestrator's result parser.

---

### Pitfall 13: Idle Detection Pattern Match Is Too Aggressive

**What goes wrong:** The idle detector fires on legitimate long-running operations (compilation, test suite) and injects a premature `continue`, causing the subagent to abandon a valid operation.

**Prevention:** Combine timeout + output-pattern matching. A `continue` is only sent if both (a) no new output for N seconds AND (b) output matches a known "waiting for input" pattern. Tune patterns against GSD's actual idle states.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|----------------|------------|
| MCP server scaffold | stdout pollution (P1), SSE deprecation (P6), throw vs isError (P7), ESM build (P10) | Lint rule + Streamable HTTP + error wrapper + tsdown |
| State persistence | Non-idempotent writes (P4), schema drift (P8) | Atomic rename pattern + schema validation on read |
| Subagent isolation | Operator context overload (P5), general-purpose agent (P11) | Structured summary returns + narrow tool scope |
| Safety caps | Runaway loop (P2) | Dual cap (count + wall-time) + circuit breaker |
| Transport / long runs | MCP timeout on long phases (P3) | Fire-and-poll pattern, never block a single MCP request |
| Deferred test capture | False negatives (P9), idle detection misfires (P13) | Configurable patterns + combination trigger |
| Final report assembly | Duplicate JSONL entries from bad resume (P4) | Idempotent state writes verified in integration test |

---

## Sources

- [Implementing MCP: Tips, Tricks and Pitfalls — Nearform](https://nearform.com/digital-community/implementing-model-context-protocol-mcp-tips-tricks-and-pitfalls/)
- [Building MCP Servers the Right Way — Mauro Canuto / Medium](https://maurocanuto.medium.com/building-mcp-servers-the-right-way-a-production-ready-guide-in-typescript-8ceb9eae9c7f)
- [Multi-agent Workflows Often Fail — GitHub Blog](https://github.blog/ai-and-ml/generative-ai/multi-agent-workflows-often-fail-heres-how-to-engineer-ones-that-dont/)
- [MCP Timeout and Retry Strategies — Octopus Blog](https://octopus.com/blog/mcp-timeout-retry)
- [Fix MCP Error -32001 — MCPcat](https://mcpcat.io/guides/fixing-mcp-error-32001-request-timeout/)
- [Claude Code Subagents — InfoQ](https://www.infoq.com/news/2025/08/claude-code-subagents/)
- [Subagents in the SDK — Anthropic Platform Docs](https://platform.claude.com/docs/en/agent-sdk/subagents)
- [State Persistence Strategies for Long-Running AI Agents — Indium Tech](https://www.indium.tech/blog/7-state-persistence-strategies-ai-agents-2026/)
- [Stop Building Agents Like Prompts, Build Them Like State Machines](https://blogs.subhanshumg.com/stop-building-agents-like-prompts-build-them-like-state-machines)
- [MCP Server Safety: Human-in-the-Loop Controls — Zeo](https://zeo.org/resources/blog/mcp-server-safety-human-in-the-loop-controls-risk-assessment)
- [Why Orchestration Matters — UiPath Blog](https://www.uipath.com/blog/ai/common-challenges-deploying-ai-agents-and-solutions-why-orchestration)
