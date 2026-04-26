# Phase 2: Safety & Isolation - Research

**Researched:** 2026-04-26
**Domain:** Subagent orchestration, safety caps, circuit breakers, phase state machine, context isolation
**Confidence:** MEDIUM (claude-agent-sdk API verified via search; structured output shape inferred from issue tracker + docs)

---

## Summary

Phase 2 builds the safety envelope around subagent execution. Three concerns must be solved together: (1) a wall-time cap that aborts a phase after 30 minutes, (2) a consecutive-continue cap that fires after 5 identical calls, and (3) full context isolation so only a structured summary object — never the raw transcript — returns to the orchestrator.

The claude-agent-sdk `query()` function accepts an `abortController` option that wires directly into the Node.js AbortController API. Passing `AbortSignal.timeout(ms)` (Node 18+) or `setTimeout(() => controller.abort(), ms)` is the correct mechanism for wall-time enforcement. The consecutive-continue cap is a pure counting guard maintained in the orchestrator — no SDK primitive exists for it. Context isolation falls out naturally from the SDK's subagent model: each `query()` call is a fresh subprocess with its own context window; what is returned is whatever the caller extracts from the result message, not the full transcript.

Phase 1 already provides atomic state writes (`writeState` with write-then-rename), the `PhaseStatus` enum (`pending | running | complete | failed`), and `StateManager`. Phase 2 must add a `PhaseExecutor` class that: transitions state, enforces caps, spawns the subagent, parses its structured summary, and writes the terminal state atomically.

**Primary recommendation:** Build a `PhaseExecutor` class in `src/execution/` that owns the full lifecycle: PENDING → RUNNING (atomic write) → subagent call with AbortController → parse structured summary → DONE/FAILED (atomic write). Keep all cap logic inside this class, not in the server.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
None — infrastructure phase, all implementation choices at Claude's discretion.

### Claude's Discretion
All implementation choices. Use ROADMAP phase goal, success criteria, and codebase conventions.

### Deferred Ideas (OUT OF SCOPE)
None.
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| SAFE-01 | Max wall-time per phase enforced (default 30 min, configurable) | AbortController + setTimeout pattern; `query()` `abortController` option |
| SAFE-02 | Max consecutive `continue` sends enforced (default 5, configurable) | Counter in PhaseExecutor; SDK `maxTurns` option as backup |
| SAFE-03 | Exceeding safety cap aborts phase with diagnostic message | AbortController.abort(); catch AbortError; write FAILED state with message |
| SAFE-04 | Circuit breaker on repeated identical subagent calls | Hash consecutive prompts; fire on N identical hashes |
| SAFE-05 | Non-recoverable error in any phase halts the run and surfaces diagnostic | Propagate error upward; orchestrator writes run-level FAILED |
| ISOL-01 | Each phase executes in a fresh Claude subagent with isolated context | Each `query()` call is a fresh subprocess — isolation is automatic |
| ISOL-02 | Only structured summaries return to the main orchestrator (not raw output) | Use `outputFormat: { type: "json_schema", schema: ... }` on `query()` |
| ISOL-03 | Phase summary includes: phase name, status, deferred tests, errors, summary text | Define `PhaseSummarySchema` (Zod); pass JSON Schema to `outputFormat` |
</phase_requirements>

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Wall-time enforcement | Orchestrator (Node.js) | — | AbortController lives in the process that spawns the subagent |
| Consecutive-continue cap | Orchestrator (PhaseExecutor) | — | Counting happens before each call, in the caller |
| Circuit breaker (identical calls) | Orchestrator (PhaseExecutor) | — | Hash comparison is a pre-call guard in the orchestrator |
| Non-recoverable error surfacing | Orchestrator | StateManager | Catch in PhaseExecutor, write FAILED, re-throw to run loop |
| Context isolation | SDK boundary | — | Each `query()` is a fresh subprocess — isolation is structural |
| Structured summary extraction | Orchestrator (PhaseExecutor) | SDK outputFormat | `outputFormat` enforces shape; Zod validates on receipt |
| Phase state transitions | StateManager | PhaseExecutor | StateManager writes; PhaseExecutor drives transitions |

---

## Standard Stack

### Core (additions to Phase 1 stack)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@anthropic-ai/claude-agent-sdk` | `^0.2.119` | Spawn isolated subagents per phase | Purpose-built for this; each call is a fresh subprocess |
| Node.js `AbortController` | built-in (Node 18+) | Wall-time cap enforcement | Standard Web API; no dependency needed |
| `AbortSignal.timeout()` | built-in (Node 18+) | Create a signal that auto-fires after N ms | One-liner vs manual setTimeout pattern |
| Zod 4 (already installed) | `^4.3.6` | Validate structured summary returned by subagent | Already in stack; parse-then-validate pattern |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `crypto.createHash` | built-in | Hash prompts for circuit breaker deduplication | SHA-256 of normalized prompt string |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `AbortSignal.timeout()` | `setTimeout(() => controller.abort(), ms)` | Both work; `AbortSignal.timeout()` is cleaner, Node 18+ only |
| Hand-rolled circuit breaker | `opossum` npm package | Opossum is feature-rich but overkill; a 20-line counter is sufficient |
| `outputFormat` JSON schema | Manual text parsing of subagent output | JSON schema approach is robust; text parsing is fragile |

**Installation:**
```bash
npm install @anthropic-ai/claude-agent-sdk
```

**Version verification:** `npm view @anthropic-ai/claude-agent-sdk version` → `0.2.119` [VERIFIED: npm registry 2026-04-26]

---

## Architecture Patterns

### System Architecture Diagram

```
autogsd-run (MCP tool)
        │
        ▼
  RunOrchestrator
  (iterates phases)
        │
        ├─── reads RunState (StateManager)
        │
        ▼
  PhaseExecutor.run(phaseIndex, runState, config)
        │
        ├─ [guard] consecutive-continue cap check ──► ABORT (SAFE-02, SAFE-04)
        │
        ├─ [transition] PENDING → RUNNING (atomic write, StateManager)
        │
        ├─ [spawn] query(prompt, { abortController, outputFormat, maxTurns })
        │         AbortController fires at T+30min (SAFE-01)
        │
        │         subagent subprocess
        │         (isolated context, full Claude Code tools)
        │              │
        │              └─ returns SDKResultMessage
        │                  { structured_output: PhaseSummary }
        │
        ├─ [parse] Zod.parse(structured_output) → PhaseSummary (ISOL-02, ISOL-03)
        │
        ├─ [handle errors] non-recoverable → throw RunHaltError (SAFE-05)
        │
        └─ [transition] RUNNING → DONE|FAILED (atomic write)
                │
                └─ PhaseSummary.deferredTests appended to RunState.deferredTests
```

### Recommended Project Structure

```
src/
├── artifacts/        # Phase 1 — unchanged
├── state/            # Phase 1 — extended with updatePhaseStatus()
├── lib/              # Phase 1 — logger
├── execution/        # NEW in Phase 2
│   ├── phase-executor.ts    # PhaseExecutor class (caps + subagent call)
│   ├── orchestrator.ts      # RunOrchestrator (iterates phases, handles SAFE-05)
│   ├── circuit-breaker.ts   # ConsecutiveCallGuard (SAFE-02, SAFE-04)
│   ├── summary-schema.ts    # PhaseSummarySchema (Zod) + JSON Schema for outputFormat
│   └── errors.ts            # RunHaltError, PhaseAbortedError
├── server.ts         # Phase 1 — will add autogsd-execute tool in Phase 3
└── index.ts          # Phase 1 — unchanged
```

### Pattern 1: Wall-Time Cap with AbortController

**What:** Wrap the `query()` call in an AbortController that fires after the configured wall-time limit.
**When to use:** Every subagent call — always enforced.

```typescript
// Source: Web-verified API shape [MEDIUM confidence]
import { query } from "@anthropic-ai/claude-agent-sdk";

async function runWithTimeout(prompt: string, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("wall-time cap exceeded")), timeoutMs);
  try {
    for await (const message of query({ prompt, options: { abortController: controller } })) {
      if (message.type === "result") {
        return message;
      }
    }
  } catch (err) {
    if (controller.signal.aborted) {
      throw new PhaseAbortedError(`Phase aborted: wall-time cap (${timeoutMs / 60000}min) exceeded`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
```

### Pattern 2: Structured Summary via outputFormat

**What:** Pass a JSON Schema to `outputFormat` so the subagent is constrained to return a typed summary object.
**When to use:** Every phase call — enforces ISOL-02 and ISOL-03.

```typescript
// Source: Web-verified (outputFormat option confirmed via issue #51 and docs) [MEDIUM confidence]
const PHASE_SUMMARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    phase: { type: "string" },
    status: { type: "string", enum: ["done", "failed"] },
    summary: { type: "string" },
    deferred_tests: { type: "array", items: { type: "string" } },
    errors: { type: "array", items: { type: "string" } },
  },
  required: ["phase", "status", "summary", "deferred_tests", "errors"],
  additionalProperties: false,
};

const result = await query({
  prompt: scopedPhasePrompt,
  options: {
    outputFormat: { type: "json_schema", schema: PHASE_SUMMARY_JSON_SCHEMA },
    abortController: controller,
    maxTurns: 50,
  },
});
// result.structured_output contains validated JSON — pass through Zod for TypeScript types
```

### Pattern 3: Consecutive-Continue Cap (SAFE-02 + SAFE-04)

**What:** Count calls to the same phase prompt hash. Fire circuit breaker after N identical hashes.
**When to use:** Before every `query()` call dispatch.

```typescript
// Source: [ASSUMED] — standard deduplication pattern
import { createHash } from "crypto";

class ConsecutiveCallGuard {
  private lastHash: string | null = null;
  private count = 0;
  private readonly max: number;

  constructor(max = 5) { this.max = max; }

  check(prompt: string): void {
    const hash = createHash("sha256").update(prompt).digest("hex");
    if (hash === this.lastHash) {
      this.count++;
      if (this.count >= this.max) {
        throw new PhaseAbortedError(`Circuit breaker: ${this.max} consecutive identical subagent calls`);
      }
    } else {
      this.lastHash = hash;
      this.count = 1;
    }
  }

  reset(): void { this.lastHash = null; this.count = 0; }
}
```

### Pattern 4: Atomic Phase State Transitions

**What:** Transition PENDING → RUNNING and RUNNING → DONE/FAILED each as a separate atomic write.
**When to use:** PhaseExecutor wraps every state change.

```typescript
// Source: Extends Phase 1 StateManager pattern [VERIFIED: codebase]
async function transitionPhase(
  manager: StateManager,
  state: RunState,
  index: number,
  newStatus: PhaseStatus,
  patch?: Partial<PhaseState>
): Promise<RunState> {
  const updated: RunState = {
    ...state,
    updatedAt: new Date().toISOString(),
    phases: state.phases.map((p, i) =>
      i === index ? { ...p, status: newStatus, ...patch } : p
    ),
  };
  await manager.writeState(updated);  // already atomic (write-then-rename)
  return updated;
}
```

### Anti-Patterns to Avoid

- **Silent error swallowing:** Never catch and ignore errors in PhaseExecutor — SAFE-05 requires surfacing diagnostics. Always write FAILED state before re-throwing.
- **Raw transcript return:** Never pass the full subagent message stream to the orchestrator. Only pass the parsed `PhaseSummary` object.
- **Unbounded maxTurns:** Always set an explicit `maxTurns` limit. The SDK has no internal bound; an unbounded agent can loop indefinitely.
- **Blocking state writes before abort:** If AbortController fires mid-write, the write may be incomplete. The existing write-then-rename pattern in StateManager already handles this correctly — do not bypass it.
- **Single AbortController for multiple phases:** Create a fresh `AbortController` per phase. Reusing one means aborting phase N also cancels phase N+1.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Subagent subprocess isolation | Manual child_process spawn + piped stdio | `query()` from claude-agent-sdk | SDK handles binary, IPC, tool wiring, model selection |
| Structured output enforcement | Text regex parsing of subagent reply | `outputFormat: { type: "json_schema" }` | Schema-enforced at generation time; parse errors are rare |
| Timeout cancellation | Custom signal propagation logic | `AbortController` + `clearTimeout` | Standard Node.js Web API; well-tested |

**Key insight:** The sdk's subagent isolation is structural — you get it for free by calling `query()`. The only hand-rolling needed is the counting guard and state machine transitions.

---

## Common Pitfalls

### Pitfall 1: `structured_output` absent even on `success` subtype
**What goes wrong:** SDK issue #277 confirms `outputFormat` can return `subtype: 'success'` with no `structured_output` when the model fails to comply with the schema after retries.
**Why it happens:** Model non-compliance after max retries; SDK does not throw, it returns a degraded result.
**How to avoid:** After extracting `result.structured_output`, always run `PhaseSummarySchema.safeParse()`. If parse fails, treat as FAILED with diagnostic "subagent did not return structured summary".
**Warning signs:** `structured_output` is `undefined` on a `success` result.

### Pitfall 2: AbortController not immediately respected
**What goes wrong:** GitHub issue #2970 reports abort signal not respected — the SDK may continue processing briefly after abort.
**Why it happens:** Internal buffering in the SDK subprocess; abort is cooperative, not preemptive.
**How to avoid:** After catching abort, do not wait for the stream to drain. Treat any `AbortError` as a terminal condition and proceed to write FAILED state immediately.
**Warning signs:** Code hangs after `controller.abort()`.

### Pitfall 3: Wall-time starts before `query()` resolves first chunk
**What goes wrong:** Timer starts at call site; if SDK initialization is slow, effective execution time is less than 30 minutes.
**Why it happens:** `setTimeout` fires from wall clock, not from first-token time.
**How to avoid:** This is acceptable for v1. Document that "wall-time" means from dispatch, not from first token.

### Pitfall 4: State left in RUNNING after process kill
**What goes wrong:** If the Node process is killed mid-transition (between PENDING→RUNNING write and RUNNING→DONE write), state is stuck in RUNNING.
**Why it happens:** Two separate atomic writes with a gap between them.
**How to avoid:** On run resume (Phase 1 `findNextIncompletePhase`), treat `running` the same as `pending` — re-run the phase. Add this to the `findNextIncompletePhase` logic or document it as a Phase 3 concern.
**Warning signs:** `findNextIncompletePhase` skips a phase whose status is `running`.

### Pitfall 5: Scoped prompt too large defeats isolation purpose
**What goes wrong:** Orchestrator injects entire run history into the scoped prompt, bloating subagent context.
**Why it happens:** Wanting to give the subagent "full context".
**How to avoid:** Scoped prompt must include only: phase goal, phase number, project path, GSD artifact paths. No previous phase output. ISOL-01 isolation is about what goes IN as well as what comes OUT.

---

## Code Examples

### PhaseExecutor skeleton

```typescript
// src/execution/phase-executor.ts [ASSUMED structure, verified patterns]
import { query } from "@anthropic-ai/claude-agent-sdk";
import type { StateManager } from "../state/manager.js";
import type { RunState } from "../state/types.js";
import { PhaseSummarySchema, PHASE_SUMMARY_JSON_SCHEMA } from "./summary-schema.js";
import { ConsecutiveCallGuard } from "./circuit-breaker.js";
import { PhaseAbortedError, RunHaltError } from "./errors.js";

export interface SafetyConfig {
  wallTimeMs: number;   // default: 30 * 60 * 1000
  maxContinues: number; // default: 5
}

export class PhaseExecutor {
  private readonly guard: ConsecutiveCallGuard;

  constructor(
    private readonly stateManager: StateManager,
    private readonly config: SafetyConfig = { wallTimeMs: 30 * 60 * 1000, maxContinues: 5 }
  ) {
    this.guard = new ConsecutiveCallGuard(config.maxContinues);
  }

  async run(phaseIndex: number, state: RunState): Promise<RunState> {
    const phase = state.phases[phaseIndex];
    const prompt = buildScopedPrompt(phase, state.projectPath);

    // SAFE-02 / SAFE-04: consecutive call guard
    this.guard.check(prompt);

    // Transition PENDING → RUNNING
    state = await transitionPhase(this.stateManager, state, phaseIndex, "running", {
      startedAt: new Date().toISOString(),
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.wallTimeMs);

    try {
      let resultMessage: unknown;
      for await (const msg of query({ prompt, options: { abortController: controller, outputFormat: { type: "json_schema", schema: PHASE_SUMMARY_JSON_SCHEMA }, maxTurns: 50 } })) {
        if ((msg as { type: string }).type === "result") {
          resultMessage = msg;
          break;
        }
      }

      const raw = (resultMessage as { structured_output?: unknown })?.structured_output;
      const parsed = PhaseSummarySchema.safeParse(raw);

      if (!parsed.success) {
        throw new Error(`Subagent did not return valid structured summary: ${parsed.error.message}`);
      }

      const summary = parsed.data;
      const newStatus = summary.status === "done" ? "complete" : "failed";
      state = await transitionPhase(this.stateManager, state, phaseIndex, newStatus, {
        completedAt: new Date().toISOString(),
        error: summary.errors.length > 0 ? summary.errors.join("; ") : undefined,
      });

      // Merge deferred tests into run state
      state = { ...state, deferredTests: [...state.deferredTests, ...summary.deferred_tests] };
      await this.stateManager.writeState(state);

      this.guard.reset();
      return state;

    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const isAbort = controller.signal.aborted;
      const diagnostic = isAbort ? `Phase aborted: wall-time cap exceeded (${this.config.wallTimeMs / 60000}min)` : message;

      state = await transitionPhase(this.stateManager, state, phaseIndex, "failed", {
        completedAt: new Date().toISOString(),
        error: diagnostic,
      });

      if (err instanceof PhaseAbortedError) throw err;
      throw new RunHaltError(diagnostic, phaseIndex, state);
    } finally {
      clearTimeout(timer);
    }
  }
}
```

### PhaseSummary Zod schema

```typescript
// src/execution/summary-schema.ts
import { z } from "zod";

export const PhaseSummarySchema = z.object({
  phase: z.string(),
  status: z.enum(["done", "failed"]),
  summary: z.string(),
  deferred_tests: z.array(z.string()),
  errors: z.array(z.string()),
});

export type PhaseSummary = z.infer<typeof PhaseSummarySchema>;

export const PHASE_SUMMARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    phase: { type: "string" },
    status: { type: "string", enum: ["done", "failed"] },
    summary: { type: "string" },
    deferred_tests: { type: "array", items: { type: "string" } },
    errors: { type: "array", items: { type: "string" } },
  },
  required: ["phase", "status", "summary", "deferred_tests", "errors"],
  additionalProperties: false,
} as const;
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Manual child_process + stdio piping | `query()` from claude-agent-sdk | 2024 | Eliminates IPC boilerplate; tools included |
| SSE transport | Streamable HTTP or stdio | MCP spec 2025-03-26 | SSE deprecated; use stdio for local |
| `AbortSignal.timeout(ms)` polyfill | Built-in Node.js 18+ | Node 18 (2022) | No package needed |

**Deprecated/outdated:**
- SSE MCP transport: deprecated March 2025; Streamable HTTP replaces it
- `ts-node`: replaced by `tsx` for zero-config TS execution

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `query()` accepts `{ abortController, outputFormat, maxTurns }` in an `options` sub-object | Code Examples | API shape may differ slightly; fix import/call at install time |
| A2 | `query()` returns an async iterable with `message.type === "result"` carrying `structured_output` | Code Examples | May need to adjust result extraction pattern |
| A3 | `outputFormat: { type: "json_schema", schema: ... }` enforces structured output | Standard Stack / Code Examples | Confirmed via issue #51 but shape of option not confirmed from types.d.ts |
| A4 | Treating `running` phases as `pending` on resume handles process-kill mid-transition | Common Pitfalls | Acceptable for v1; may cause double-execution of a partially done phase |

**Verified claims:** AbortController support [MEDIUM: issue tracker], `outputFormat` option existence [MEDIUM: official docs + issue #51], `maxTurns` option [MEDIUM: official docs], atomic write pattern from Phase 1 [VERIFIED: codebase].

---

## Open Questions

1. **Exact `query()` call signature**
   - What we know: `query({ prompt, options: { ... } })` based on docs + issues
   - What's unclear: Whether `abortController` is nested inside `options` or top-level
   - Recommendation: Install the package in Wave 0 and run `tsc --noEmit` to catch any shape mismatch immediately

2. **Does `outputFormat` work without a beta flag?**
   - What we know: Documented as stable feature
   - What's unclear: Whether it requires a specific model or beta header
   - Recommendation: Test in Wave 0 smoke test with a trivial schema

3. **`running` state on resume**
   - What we know: `findNextIncompletePhase` currently only matches `!== "complete"`
   - What's unclear: Whether Phase 2 should fix this or leave it for Phase 3
   - Recommendation: Phase 2 should handle it — it's a direct consequence of the state machine being introduced here

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js >=18 | AbortSignal.timeout, AbortController built-in | Assumed ✓ | >=22.18.0 per engines field | — |
| `@anthropic-ai/claude-agent-sdk` | ISOL-01, ISOL-02, SAFE-01 | NOT installed | — | Must install in Wave 0 |
| Claude Code CLI (claude binary) | claude-agent-sdk requires it at runtime | Unknown | — | SDK will fail without it |

**Missing dependencies with no fallback:**
- `@anthropic-ai/claude-agent-sdk` — must be installed before any subagent code runs
- Claude Code CLI binary — required by the SDK at runtime; must be available in PATH

**Missing dependencies with fallback:**
- None

---

## Security Domain

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V5 Input Validation | Yes | Zod parse on PhaseSummary before consuming |
| V4 Access Control | Partial | Scoped prompt must not leak secrets from run state |

**Known Threat Patterns:**

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Prompt injection via project path | Tampering | Validate `projectPath` is an absolute path; never interpolate unsanitized |
| Runaway subagent loop | DoS | Wall-time cap (SAFE-01) + consecutive-continue cap (SAFE-02) |
| State corruption on concurrent access | Tampering | Write-then-rename atomic pattern (already in StateManager) |

---

## Sources

### Primary (HIGH confidence)
- [VERIFIED: npm registry 2026-04-26] `@anthropic-ai/claude-agent-sdk` v0.2.119
- [VERIFIED: codebase] `StateManager.writeState()` — write-then-rename atomic pattern in `src/state/manager.ts`
- [VERIFIED: codebase] `PhaseStatusSchema` — `pending|running|complete|failed` in `src/state/schema.ts`

### Secondary (MEDIUM confidence)
- [Agent SDK TypeScript reference](https://platform.claude.com/docs/en/agent-sdk/typescript) — `query()` options including `abortController`, `maxTurns`, `outputFormat`
- [Agent SDK subagents](https://platform.claude.com/docs/en/agent-sdk/subagents) — isolation model, SubagentStart/SubagentStop hooks
- [Structured outputs](https://platform.claude.com/docs/en/agent-sdk/structured-outputs) — `outputFormat: { type: "json_schema" }` pattern
- [GitHub issue #277](https://github.com/anthropics/claude-agent-sdk-typescript/issues/277) — `structured_output` absent on success subtype
- [GitHub issue #2970](https://github.com/anthropics/claude-code/issues/2970) — AbortController not immediately respected

### Tertiary (LOW confidence)
- WebSearch results on circuit breaker pattern in TypeScript — standard approach confirmed by multiple sources

---

## Metadata

**Confidence breakdown:**
- Standard stack: MEDIUM — `@anthropic-ai/claude-agent-sdk` verified on npm; API shape inferred from docs + issues, not types.d.ts
- Architecture: HIGH — patterns follow directly from Phase 1 codebase conventions + SDK isolation model
- Pitfalls: MEDIUM — AbortController issue verified via GitHub; structured_output issue verified via GitHub

**Research date:** 2026-04-26
**Valid until:** 2026-05-10 (claude-agent-sdk is fast-moving; re-verify API shape at install time)
