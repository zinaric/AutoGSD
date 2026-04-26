# Phase 1: Foundation - Research

**Researched:** 2026-04-26
**Domain:** MCP server bootstrap, atomic state persistence, GSD artifact parsing, TypeScript build pipeline
**Confidence:** HIGH

## Summary

Phase 1 builds the skeleton that every subsequent phase depends on: a working stdio MCP server, atomic JSON state files, and a validated reader for GSD planning artifacts (ROADMAP.md, STATE.md, REQUIREMENTS.md). The stack is fully specified in CLAUDE.md and all versions have been verified against the npm registry. No existing source code exists in the repo — this is a greenfield implementation.

The critical constraint is that stdio MCP servers must never write to stdout. Any `console.log` call corrupts the JSON-RPC stream. ESLint must enforce this at the lint level, and pino must be configured to write to stderr or a file. The "fire-and-poll" shape (tool call returns a run ID immediately, client polls for status) is the correct pattern for long-running operations and must be proven in this phase even though full execution comes in Phase 3.

**Primary recommendation:** Scaffold with `@modelcontextprotocol/sdk` StdioServerTransport, write state atomically via `fs.rename()` after writing to a `.tmp` file, parse GSD artifacts with Zod 4 schemas that throw on violation, and enforce no-stdout via ESLint `no-restricted-globals`.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| MCP tool registration & JSON-RPC dispatch | MCP Server (Node.js process) | — | Stdio transport owns the protocol layer |
| State read/write/resume | MCP Server (fs/promises) | — | Local process owns its own state files |
| GSD artifact parsing | MCP Server | — | Server reads planning artifacts from disk |
| Run ID generation | MCP Server | — | Server creates and owns run identifiers |
| Logging | MCP Server (stderr/file) | — | stdout is reserved for MCP protocol |
| Build pipeline | tsup (CI/local) | — | Produces distributable CJS+ESM bundle |

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
All implementation choices are at Claude's discretion — pure infrastructure phase.

### Claude's Discretion
Full discretion: project structure, module boundaries, file naming conventions, Zod schema design, ESLint rule selection, tsconfig settings, test approach.

### Deferred Ideas (OUT OF SCOPE)
None — infrastructure phase.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| STATE-01 | Run state persists to JSON files after every phase transition | `fs/promises` writeFile to `.autogsd/runs/run-{timestamp}.json`; Zod schema validates state shape before write |
| STATE-02 | Re-invocation on partial run resumes from next incomplete phase | State file contains `phases[]` array with `status: "complete" \| "pending" \| "failed"`; resume logic finds first non-complete |
| STATE-03 | State writes are atomic (write-then-rename) | Write to `run-{id}.json.tmp`, then `fs.rename()` — rename is atomic on POSIX and near-atomic on Windows NTFS |
| STATE-04 | Each run gets a unique state file (`state/run-{timestamp}.json`) | `Date.now()` or `crypto.randomUUID()` as run ID; directory: `.autogsd/runs/` |
| EXEC-04 | GSD artifact reader parses ROADMAP.md, STATE.md, REQUIREMENTS.md natively | Markdown parser extracts structured sections; Zod validates extracted shape; aborts with clear error on violation |
| EXEC-05 | Phase discovery extracts phase list from ROADMAP.md | Regex or remark parses `### Phase N:` headings + goal/success criteria blocks |
| DLVR-05 | MCP server uses stdio transport | `StdioServerTransport` from `@modelcontextprotocol/sdk`; server spawned as child process by Claude Code |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@modelcontextprotocol/sdk` | `1.29.0` | MCP server runtime, tool registration, StdioServerTransport | Official Anthropic SDK; v1.x is production-stable [VERIFIED: npm registry] |
| `zod` | `4.3.6` | Schema validation for state files and GSD artifacts | 14x faster than v3, GA since July 2025, community standard for MCP tool schemas [VERIFIED: npm registry] |
| `pino` | `10.3.1` | Structured logging to stderr/file | Never writes to stdout; JSON in prod, pretty in dev [VERIFIED: npm registry] |
| `typescript` | `^5.5` | Language | Required by Zod 4; strict mode catches protocol edge cases [ASSUMED] |
| Node.js | `>=22.18.0` | Runtime | Built-in type stripping; LTS with ESM maturity [ASSUMED] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `tsup` | `8.5.1` | Build: CJS+ESM output | Distribution bundle; wraps esbuild [VERIFIED: npm registry] |
| `tsx` | `4.21.0` | Dev runner | Zero-config TS execution without build step [VERIFIED: npm registry] |
| `pino-pretty` | latest | Human-readable dev logs | Dev only; `NODE_ENV !== production` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `fs.rename()` atomic write | `fs-extra` atomicWrite | `fs.rename()` is built-in, no dependency; adequate for single-process |
| Zod 4 schema validation | Hand-rolled JSON validation | Zod gives typed output + rich error messages for free |
| pino | winston | pino is 5-8x faster; simpler stderr config |

**Installation:**
```bash
npm install @modelcontextprotocol/sdk zod pino
npm install -D typescript tsup tsx pino-pretty @types/node eslint @typescript-eslint/eslint-plugin
```

**Version verification:** All versions confirmed against npm registry on 2026-04-26.

## Architecture Patterns

### System Architecture Diagram

```
Claude Code (client)
       |
       | JSON-RPC over stdio
       v
  MCP Server (index.ts)
  ┌────────────────────────────────────┐
  │  StdioServerTransport              │
  │  server.tool("autogsd-run", ...)   │
  │         |                          │
  │         v                          │
  │  Run Manager                       │
  │  ├── generate run ID               │
  │  ├── write initial state (atomic)  │
  │  └── return { runId } immediately  │
  │                                    │
  │  Artifact Reader                   │
  │  ├── read ROADMAP.md               │
  │  ├── parse phase list (regex)      │
  │  ├── validate with Zod schema      │
  │  └── abort with error on violation │
  │                                    │
  │  State Manager                     │
  │  ├── read run-{id}.json            │
  │  ├── find next incomplete phase    │
  │  └── write atomically (tmp→rename) │
  └────────────────────────────────────┘
       |
       v
  .autogsd/runs/run-{timestamp}.json
  .autogsd/logs/autogsd.log
```

### Recommended Project Structure
```
src/
├── index.ts              # MCP server entry point, tool registration
├── server.ts             # Server bootstrap, StdioServerTransport setup
├── state/
│   ├── schema.ts         # Zod schemas for run state
│   ├── manager.ts        # read/write/resume logic, atomic writes
│   └── types.ts          # Inferred types from Zod schemas
├── artifacts/
│   ├── reader.ts         # ROADMAP.md / STATE.md / REQUIREMENTS.md parser
│   ├── schema.ts         # Zod schemas for GSD artifacts
│   └── phases.ts         # Phase extraction from ROADMAP.md
└── lib/
    └── logger.ts         # pino instance configured for stderr
```

### Pattern 1: Stdio MCP Server Bootstrap
**What:** Register server with StdioServerTransport; tool returns immediately with run ID
**When to use:** All MCP tools that trigger long-running work

```typescript
// Source: @modelcontextprotocol/sdk official pattern
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "autogsd", version: "0.1.0" });

server.tool(
  "autogsd-run",
  { projectPath: z.string() },
  async ({ projectPath }) => {
    const runId = `run-${Date.now()}`;
    await initRunState(runId, projectPath); // atomic write
    return {
      content: [{ type: "text", text: JSON.stringify({ runId }) }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
```

### Pattern 2: Atomic State Write
**What:** Write JSON state to `.tmp` then rename — prevents half-written files on crash
**When to use:** Every state mutation

```typescript
// Source: Node.js fs/promises — write-then-rename is POSIX atomic
import { writeFile, rename, mkdir } from "fs/promises";
import path from "path";

async function writeStateAtomic(runId: string, state: RunState): Promise<void> {
  const dir = path.join(".autogsd", "runs");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${runId}.json`);
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(state, null, 2), "utf-8");
  await rename(tmp, file); // atomic on POSIX; near-atomic on NTFS
}
```

### Pattern 3: Zod Schema Abort on Violation
**What:** Parse GSD artifact, throw structured error if schema mismatch
**When to use:** Artifact reader entry point

```typescript
// Source: Zod 4 safeParse pattern
import { z } from "zod";

const RoadmapSchema = z.object({
  phases: z.array(z.object({
    number: z.number(),
    name: z.string(),
    goal: z.string(),
    requirements: z.array(z.string()),
  })).min(1),
});

function parseRoadmap(raw: unknown): z.infer<typeof RoadmapSchema> {
  const result = RoadmapSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `ROADMAP.md schema violation: ${result.error.issues.map(i => i.message).join("; ")}`
    );
  }
  return result.data;
}
```

### Pattern 4: pino Logger (stderr only)
**What:** All logging goes to stderr or file; stdout is 100% reserved for MCP JSON-RPC
**When to use:** Replace every console.log/warn/error

```typescript
// Source: pino docs — destination: stderr
import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
}, pino.destination({ dest: 2, sync: false })); // fd 2 = stderr
```

### Pattern 5: ESLint no-console enforcement
**What:** Ban console.* at lint level so stdout pollution is a compile-time error
**When to use:** eslint.config.mjs

```javascript
// Source: ESLint built-in rule
rules: {
  "no-console": "error",  // ban all console.* calls
}
```

### Anti-Patterns to Avoid
- **console.log anywhere:** Corrupts the JSON-RPC stream silently; ESLint must catch this
- **Non-atomic state writes:** `writeFile` alone can produce corrupt files on crash; always use tmp+rename
- **Silent schema failures:** Returning `null` or partial data on parse error causes downstream misrouting; always throw with a clear message
- **Synchronous fs calls:** `fs.writeFileSync` blocks the event loop and stalls MCP responses; use `fs/promises` throughout
- **stdout-bound pino transport:** `pino()` with no destination defaults to stdout — always specify `pino.destination(2)` for stderr

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| MCP protocol framing | Custom JSON-RPC parser | `@modelcontextprotocol/sdk` | Protocol has framing, versioning, capability negotiation complexity |
| Schema validation | Manual type guards | `zod` | Edge cases in optional fields, nested objects, union types |
| Log formatting | console.log wrappers | `pino` | Structured JSON, levels, transports, zero stdout risk |
| TypeScript bundling | Custom esbuild config | `tsup` | CJS+ESM dual output, source maps, declaration files handled |

**Key insight:** The MCP SDK handles all JSON-RPC framing; the server only declares tools and returns content objects. Reimplementing any layer below tool handlers is wasted work.

## Common Pitfalls

### Pitfall 1: stdout Pollution Kills MCP Communication
**What goes wrong:** Any write to stdout (console.log, process.stdout.write, uncaught exception stack trace) breaks JSON-RPC framing — client sees garbage and disconnects.
**Why it happens:** Node.js default error handling writes to stdout; pino defaults to stdout.
**How to avoid:** Configure pino with `pino.destination(2)` at startup; add `no-console` ESLint rule; set `process.on('uncaughtException', ...)` to write to stderr.
**Warning signs:** MCP client disconnects immediately after connecting; "unexpected token" errors in client logs.

### Pitfall 2: Windows NTFS Rename Semantics
**What goes wrong:** `fs.rename()` fails with EXDEV if tmp and target are on different drives; on Windows it also fails if target exists.
**Why it happens:** Windows rename-over-existing-file requires explicit delete first in some cases.
**How to avoid:** Write tmp to the same directory as target (same drive guaranteed); handle ENOENT on pre-delete gracefully.
**Warning signs:** `EXDEV` or `EPERM` errors on state write in Windows CI.

### Pitfall 3: Zod v3 vs v4 API Differences
**What goes wrong:** Stack Overflow and blog posts show Zod v3 patterns (`z.string().optional()` chaining differs); importing from wrong subpath.
**Why it happens:** Zod 4 changed internal structure; some patterns look identical but behave differently.
**How to avoid:** Import only from `"zod"` (not `"zod/v4"`); use `z.object({}).safeParse()` pattern verified against Zod 4 docs.
**Warning signs:** Type errors on `.parse()` return type; unexpected `undefined` in parsed output.

### Pitfall 4: ROADMAP.md Parsing Fragility
**What goes wrong:** Markdown heading levels, whitespace, or section order varies — regex breaks silently and returns empty phase list.
**Why it happens:** GSD generates ROADMAP.md with a specific format, but format isn't formally specified.
**How to avoid:** Write parser defensively with multiple heading patterns; validate output with Zod (min(1) on phases array) so empty parse throws rather than silently succeeds.
**Warning signs:** `phases: []` with no error; phase count is 0.

### Pitfall 5: tsup ESM/CJS Dual Output Requires Package.json exports
**What goes wrong:** tsup produces both `.js` (CJS) and `.mjs` (ESM) but MCP SDK picks the wrong one without `exports` field in package.json.
**Why it happens:** Node.js module resolution needs explicit `exports` map for dual-format packages.
**How to avoid:** Add `exports` field to package.json pointing `.` to both `import` and `require` entrypoints.

## Code Examples

### tsup.config.ts
```typescript
// Source: tsup docs + MCP community convention
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: true,
  clean: true,
  splitting: false,
  sourcemap: true,
});
```

### tsconfig.json (strict TypeScript 5.5)
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "moduleResolution": "Node16",
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "noUncheckedIndexedAccess": true,
    "outDir": "dist",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "esModuleInterop": true
  },
  "include": ["src"]
}
```

### Run State Zod Schema
```typescript
import { z } from "zod";

export const PhaseStatusSchema = z.enum(["pending", "running", "complete", "failed"]);

export const PhaseStateSchema = z.object({
  number: z.number(),
  name: z.string(),
  status: PhaseStatusSchema,
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  error: z.string().optional(),
});

export const RunStateSchema = z.object({
  runId: z.string(),
  projectPath: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  phases: z.array(PhaseStateSchema).min(1),
  deferredTests: z.array(z.string()),
});

export type RunState = z.infer<typeof RunStateSchema>;
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| SSE transport | Streamable HTTP (or stdio for local) | MCP spec March 2025 | SSE deprecated; don't implement SSE |
| Zod 3 | Zod 4 | July 2025 | 14x faster; use v4 for all new projects |
| `ts-node` | `tsx` | 2024 | tsx is faster, no config needed |

**Deprecated/outdated:**
- SSE (`EventSource`) transport: deprecated in MCP spec 2025-03-26; replaced by Streamable HTTP
- `ts-node`: slower, requires more config; replaced by `tsx` for dev

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | TypeScript 5.5 strict mode has no breaking changes vs 5.4 for this stack | Standard Stack | Minor: would need tsconfig adjustments |
| A2 | Node.js 22.18.0 type-stripping works with `@modelcontextprotocol/sdk` imports | Standard Stack | Low: tsx handles compilation in dev; tsup handles in prod |
| A3 | `fs.rename()` on Windows NTFS is sufficiently atomic for single-process state | Pitfalls | Medium: concurrent runs could corrupt; acceptable for v1 single-user |

## Open Questions

1. **ROADMAP.md exact heading format**
   - What we know: GSD generates ROADMAP.md with `### Phase N:` headings
   - What's unclear: Whether success criteria are always in a specific sub-section or freeform
   - Recommendation: Write parser with broad regex, validate output strictly with Zod

2. **pino-pretty dev vs prod switching**
   - What we know: pino supports transport configuration
   - What's unclear: Whether `NODE_ENV` check or a separate `--dev` flag is cleaner
   - Recommendation: Use `NODE_ENV !== "production"` check in `logger.ts`

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Runtime | Assumed present (Windows dev machine) | >=22.18.0 needed | — |
| npm | Package install | Assumed present | — | — |
| Git | Version control | Present (confirmed: git repo exists) | — | — |

**Missing dependencies with no fallback:** None identified. npm install handles all library dependencies.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest (recommended — ESM-native, fast, TypeScript-first) |
| Config file | `vitest.config.ts` — Wave 0 gap |
| Quick run command | `npx vitest run --reporter=verbose` |
| Full suite command | `npx vitest run` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| STATE-01 | State JSON written after phase transition | unit | `npx vitest run src/state/manager.test.ts` | Wave 0 |
| STATE-02 | Resume from next incomplete phase | unit | `npx vitest run src/state/manager.test.ts` | Wave 0 |
| STATE-03 | Atomic write: tmp file renamed | unit | `npx vitest run src/state/manager.test.ts` | Wave 0 |
| STATE-04 | Unique run ID per invocation | unit | `npx vitest run src/state/manager.test.ts` | Wave 0 |
| EXEC-04 | Artifact reader parses ROADMAP/STATE/REQUIREMENTS | unit | `npx vitest run src/artifacts/reader.test.ts` | Wave 0 |
| EXEC-05 | Phase list extracted from ROADMAP.md | unit | `npx vitest run src/artifacts/phases.test.ts` | Wave 0 |
| DLVR-05 | MCP server accepts stdio connection, returns tool response | smoke | `npx vitest run src/server.smoke.test.ts` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run --reporter=verbose`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `src/state/manager.test.ts` — covers STATE-01, STATE-02, STATE-03, STATE-04
- [ ] `src/artifacts/reader.test.ts` — covers EXEC-04
- [ ] `src/artifacts/phases.test.ts` — covers EXEC-05
- [ ] `src/server.smoke.test.ts` — covers DLVR-05 (spawn server as child, send JSON-RPC, verify response)
- [ ] `vitest.config.ts` — framework config
- [ ] Framework install: `npm install -D vitest`

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | No | MCP client owns auth; server is local stdio |
| V3 Session Management | No | Stateless tool calls; run ID is not a session token |
| V4 Access Control | No | Single-user local process |
| V5 Input Validation | Yes | Zod schemas on all tool inputs and artifact reads |
| V6 Cryptography | No | No secrets in Phase 1 |

### Known Threat Patterns for MCP stdio servers

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Path traversal in projectPath | Tampering | `path.resolve()` + validate stays within allowed root |
| Malformed JSON state file (corrupt run) | Tampering | Zod validates on read; abort with error on violation |
| Log injection via artifact content | Tampering | pino serializes values; don't interpolate raw strings into log messages |

## Sources

### Primary (HIGH confidence)
- npm registry (2026-04-26) — `@modelcontextprotocol/sdk@1.29.0`, `zod@4.3.6`, `pino@10.3.1`, `tsup@8.5.1`, `tsx@4.21.0` — all verified
- CLAUDE.md technology stack section — comprehensive stack research already completed for this project

### Secondary (MEDIUM confidence)
- MCP spec (2025-03-26) — SSE deprecation, Streamable HTTP as replacement [ASSUMED from CLAUDE.md citation]
- Zod v4 release notes — 14x performance improvement, GA July 2025 [ASSUMED from CLAUDE.md citation]

### Tertiary (LOW confidence)
- Windows NTFS rename atomicity behavior — based on training knowledge, not empirically verified

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all versions verified against npm registry 2026-04-26
- Architecture: HIGH — patterns follow official MCP SDK conventions documented in CLAUDE.md
- Pitfalls: MEDIUM — stdout/rename pitfalls are well-known; Windows NTFS specifics are LOW

**Research date:** 2026-04-26
**Valid until:** 2026-05-26 (stable libraries; MCP SDK moves slowly)
