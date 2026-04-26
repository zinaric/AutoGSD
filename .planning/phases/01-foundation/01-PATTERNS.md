# Phase 1: Foundation - Pattern Map

**Mapped:** 2026-04-26
**Files analyzed:** 11 (new files — greenfield project)
**Analogs found:** 0 / 11 (no existing source code in repo)
**Pattern source:** RESEARCH.md code examples + official SDK documentation

> This is a greenfield project. No TypeScript source files exist in the AutoGSD repo.
> The GPD sibling project (c:\Users\Mathias\Documents\GPD) is a different domain
> (KPI/reporting) with no MCP patterns. All patterns below are sourced from
> RESEARCH.md verified examples and the official @modelcontextprotocol/sdk docs.

---

## File Classification

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `src/index.ts` | entry-point | request-response | none | no-analog |
| `src/server.ts` | server-bootstrap | request-response | none | no-analog |
| `src/state/schema.ts` | model | transform | none | no-analog |
| `src/state/types.ts` | model | transform | none | no-analog |
| `src/state/manager.ts` | service | file-I/O | none | no-analog |
| `src/artifacts/schema.ts` | model | transform | none | no-analog |
| `src/artifacts/reader.ts` | service | file-I/O | none | no-analog |
| `src/artifacts/phases.ts` | utility | transform | none | no-analog |
| `src/lib/logger.ts` | utility | — | none | no-analog |
| `tsup.config.ts` | config | — | none | no-analog |
| `vitest.config.ts` | config | — | none | no-analog |

---

## Pattern Assignments

### `src/index.ts` (entry-point, request-response)

**Analog:** none — use RESEARCH.md Pattern 1
**Role:** Imports server bootstrap, connects transport, starts process.

**Core pattern** (from RESEARCH.md lines 144–166):
```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { logger } from "./lib/logger.js";

const server = new McpServer({ name: "autogsd", version: "0.1.0" });

server.tool(
  "autogsd-run",
  { projectPath: z.string() },
  async ({ projectPath }) => {
    const runId = `run-${Date.now()}`;
    await initRunState(runId, projectPath);
    return {
      content: [{ type: "text", text: JSON.stringify({ runId }) }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
```

**Critical constraint:** No `console.log` anywhere — stdout is 100% reserved for MCP JSON-RPC. Use `logger` (pino to stderr) for all output.

**Process error handling** (add to index.ts):
```typescript
process.on("uncaughtException", (err) => {
  logger.error({ err }, "uncaughtException");
  process.exit(1);
});
process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "unhandledRejection");
  process.exit(1);
});
```

---

### `src/server.ts` (server-bootstrap, request-response)

**Analog:** none — use RESEARCH.md Pattern 1
**Role:** Creates and configures the McpServer instance; registers all tools; returns server ready for transport.

**Core pattern:**
```typescript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { StateManager } from "./state/manager.js";
import { ArtifactReader } from "./artifacts/reader.js";
import { logger } from "./lib/logger.js";

export function createServer(): McpServer {
  const server = new McpServer({ name: "autogsd", version: "0.1.0" });
  // tool registrations here
  return server;
}
```

---

### `src/state/schema.ts` (model, transform)

**Analog:** none — use RESEARCH.md "Run State Zod Schema" example
**Role:** Zod 4 schemas that define the shape of `.autogsd/runs/run-{id}.json`. Single source of truth for state structure.

**Core pattern** (from RESEARCH.md lines 326–350):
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
```

**Zod 4 import rule:** Import only from `"zod"` — never `"zod/v4"`.

---

### `src/state/types.ts` (model, transform)

**Analog:** none
**Role:** Re-exports inferred TypeScript types from Zod schemas so other modules import types without importing Zod.

**Core pattern:**
```typescript
import type { z } from "zod";
import type {
  RunStateSchema,
  PhaseStateSchema,
  PhaseStatusSchema,
} from "./schema.js";

export type RunState = z.infer<typeof RunStateSchema>;
export type PhaseState = z.infer<typeof PhaseStateSchema>;
export type PhaseStatus = z.infer<typeof PhaseStatusSchema>;
```

---

### `src/state/manager.ts` (service, file-I/O)

**Analog:** none — use RESEARCH.md Pattern 2
**Role:** All read/write/resume operations against state JSON files. Every write is atomic (tmp → rename).

**Atomic write pattern** (from RESEARCH.md lines 172–185):
```typescript
import { writeFile, rename, mkdir, readFile } from "fs/promises";
import path from "path";
import { RunStateSchema } from "./schema.js";
import type { RunState } from "./types.js";

const STATE_DIR = path.join(".autogsd", "runs");

export async function writeStateAtomic(runId: string, state: RunState): Promise<void> {
  await mkdir(STATE_DIR, { recursive: true });
  const file = path.join(STATE_DIR, `${runId}.json`);
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(state, null, 2), "utf-8");
  await rename(tmp, file); // atomic on POSIX; near-atomic on NTFS
}
```

**Read + validate pattern** (from RESEARCH.md Pattern 3 adapted):
```typescript
export async function readState(runId: string): Promise<RunState> {
  const file = path.join(STATE_DIR, `${runId}.json`);
  const raw = JSON.parse(await readFile(file, "utf-8"));
  const result = RunStateSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`State file corrupt for ${runId}: ${result.error.issues.map(i => i.message).join("; ")}`);
  }
  return result.data;
}
```

**Resume pattern:**
```typescript
export function findNextIncompletePhase(state: RunState): number | null {
  const idx = state.phases.findIndex(p => p.status !== "complete");
  return idx === -1 ? null : idx;
}
```

**Windows NTFS rename guard** (from RESEARCH.md Pitfall 2): Write tmp to same directory as target to guarantee same drive and avoid EXDEV.

---

### `src/artifacts/schema.ts` (model, transform)

**Analog:** none — use RESEARCH.md Pattern 3
**Role:** Zod schemas for parsed GSD artifacts (ROADMAP.md, STATE.md, REQUIREMENTS.md).

**Core pattern:**
```typescript
import { z } from "zod";

export const PhaseSchema = z.object({
  number: z.number(),
  name: z.string(),
  goal: z.string(),
  requirements: z.array(z.string()),
});

export const RoadmapSchema = z.object({
  phases: z.array(PhaseSchema).min(1),
});

export const GsdStateSchema = z.object({
  currentPhase: z.number().optional(),
  status: z.string().optional(),
});

export const RequirementsSchema = z.object({
  items: z.array(z.string()),
});
```

**Abort-on-violation pattern** (from RESEARCH.md lines 204–212):
```typescript
export function parseRoadmap(raw: unknown): z.infer<typeof RoadmapSchema> {
  const result = RoadmapSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(
      `ROADMAP.md schema violation: ${result.error.issues.map(i => i.message).join("; ")}`
    );
  }
  return result.data;
}
```

---

### `src/artifacts/reader.ts` (service, file-I/O)

**Analog:** none
**Role:** Reads raw markdown files from disk, delegates to `phases.ts` for parsing, validates with Zod schemas, throws on any violation.

**Core pattern:**
```typescript
import { readFile } from "fs/promises";
import path from "path";
import { extractPhases } from "./phases.js";
import { parseRoadmap } from "./schema.js";
import type { z } from "zod";
import type { RoadmapSchema } from "./schema.js";

export async function readRoadmap(projectPath: string): Promise<z.infer<typeof RoadmapSchema>> {
  const file = path.join(projectPath, ".planning", "ROADMAP.md");
  const content = await readFile(file, "utf-8");
  const raw = extractPhases(content);   // parse markdown to raw object
  return parseRoadmap(raw);             // validate with Zod, throw on violation
}
```

**Path safety:** Always use `path.resolve(projectPath)` and validate the resolved path stays within an allowed root before reading (from RESEARCH.md security: path traversal mitigation).

---

### `src/artifacts/phases.ts` (utility, transform)

**Analog:** none
**Role:** Regex-based markdown parser that extracts phase list from ROADMAP.md raw string. Returns `unknown` — caller passes to Zod for validation.

**Core pattern** (from RESEARCH.md Pitfall 4 — defensive multi-pattern regex):
```typescript
// Matches: "### Phase 1: Foundation" or "## Phase 1 - Foundation"
const PHASE_HEADING = /^#{2,3}\s+Phase\s+(\d+)[:\-\s]+(.+)$/im;

export function extractPhases(markdown: string): unknown {
  const lines = markdown.split("\n");
  // Parse headings + collect goal/requirements blocks
  // Return structured object; validate min(1) via Zod caller
  // ...
}
```

**Defensive rule:** Never return `phases: []` without throwing — Zod `.min(1)` catches empty parses as schema violations upstream.

---

### `src/lib/logger.ts` (utility)

**Analog:** none — use RESEARCH.md Pattern 4
**Role:** Single pino instance configured to write to stderr (fd 2). Imported by all other modules; never console.log.

**Core pattern** (from RESEARCH.md lines 219–225):
```typescript
import pino from "pino";

export const logger = pino(
  {
    level: process.env.LOG_LEVEL ?? "info",
    transport:
      process.env.NODE_ENV !== "production"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
  },
  pino.destination({ dest: 2, sync: false }) // fd 2 = stderr
);
```

**Critical:** `pino()` with no destination defaults to stdout — always specify `pino.destination(2)`.

---

### `tsup.config.ts` (config)

**Analog:** none — use RESEARCH.md "tsup.config.ts" example
**Role:** Build configuration producing CJS + ESM dual output.

**Core pattern** (from RESEARCH.md lines 291–302):
```typescript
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

**Requires:** `exports` field in `package.json` with both `import` and `require` entrypoints (from RESEARCH.md Pitfall 5).

---

### `vitest.config.ts` (config)

**Analog:** none — Vitest ESM-native config
**Role:** Test framework configuration for Vitest (ESM-native, TypeScript-first).

**Core pattern:**
```typescript
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "src/**/*.smoke.test.ts"],
    reporter: "verbose",
  },
});
```

---

## Shared Patterns

### No-stdout Enforcement
**Source:** RESEARCH.md Pattern 5 + Pitfall 1
**Apply to:** `eslint.config.mjs` (all source files via ESLint rule)
```javascript
rules: {
  "no-console": "error",
}
```

### Zod safeParse + Throw on Violation
**Source:** RESEARCH.md Pattern 3
**Apply to:** `src/state/manager.ts`, `src/artifacts/reader.ts`, `src/artifacts/schema.ts`

Pattern: always `safeParse()`, never `.parse()` directly — check `result.success`, throw structured error on failure with `result.error.issues`.

### fs/promises Throughout
**Source:** RESEARCH.md Anti-Patterns
**Apply to:** `src/state/manager.ts`, `src/artifacts/reader.ts`

Never use synchronous `fs.*Sync` calls — they block the event loop and stall MCP responses.

### path.resolve Safety
**Source:** RESEARCH.md Security Domain
**Apply to:** `src/artifacts/reader.ts`, `src/state/manager.ts`

Always resolve `projectPath` with `path.resolve()` before constructing file paths to prevent path traversal.

---

## No Analog Found

All 11 files have no close codebase match. This is expected — AutoGSD is a greenfield project with no existing TypeScript source.

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `src/index.ts` | entry-point | request-response | No MCP servers exist in repo |
| `src/server.ts` | server-bootstrap | request-response | No MCP servers exist in repo |
| `src/state/schema.ts` | model | transform | No Zod schemas exist in repo |
| `src/state/types.ts` | model | transform | Greenfield |
| `src/state/manager.ts` | service | file-I/O | No state managers exist in repo |
| `src/artifacts/schema.ts` | model | transform | No GSD artifact schemas exist |
| `src/artifacts/reader.ts` | service | file-I/O | No markdown readers exist |
| `src/artifacts/phases.ts` | utility | transform | No phase parsers exist |
| `src/lib/logger.ts` | utility | — | No pino loggers exist in repo |
| `tsup.config.ts` | config | — | No tsup configs exist |
| `vitest.config.ts` | config | — | No vitest configs exist |

**Planner action:** Use RESEARCH.md code examples as the canonical patterns for all files above. Pattern excerpts in this document reproduce those examples verbatim.

---

## Metadata

**Analog search scope:** `C:\Users\Mathias\Documents\AutoGSD\src\**` (does not exist), `C:\Users\Mathias\Documents\GPD\src\**` (wrong domain — KPI reporting, no MCP patterns)
**Files scanned:** 0 TypeScript source files in AutoGSD; GPD excluded (domain mismatch)
**Pattern source:** RESEARCH.md verified examples (2026-04-26) + official @modelcontextprotocol/sdk documentation
**Pattern extraction date:** 2026-04-26
