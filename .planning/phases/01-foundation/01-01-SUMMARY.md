---
phase: 01-foundation
plan: "01"
subsystem: scaffold
tags: [mcp, typescript, build-toolchain, pino, tsup, vitest, eslint]
dependency_graph:
  requires: []
  provides: [mcp-server-scaffold, build-pipeline, logger]
  affects: [all subsequent plans]
tech_stack:
  added:
    - "@modelcontextprotocol/sdk@^1.29.0"
    - "zod@^4.3.6"
    - "pino@^10.3.1"
    - "typescript@^5.5"
    - "tsup@^8.5.1"
    - "tsx@^4.x"
    - "vitest@^4.1.5"
    - "eslint@^9.x + @typescript-eslint/*"
  patterns:
    - StdioServerTransport for MCP stdio protocol
    - pino to fd 2 (stderr-only logging)
    - async main() wrapper to avoid CJS top-level await error
    - ignoreDeprecations: "6.0" in tsconfig to silence tsup DTS baseUrl warning
key_files:
  created:
    - package.json
    - tsconfig.json
    - tsup.config.ts
    - vitest.config.ts
    - eslint.config.mjs
    - .gitignore
    - src/index.ts
    - src/server.ts
    - src/lib/logger.ts
  modified: []
decisions:
  - "Wrapped top-level await in async main() to support CJS output format from tsup"
  - "Added ignoreDeprecations: 6.0 to tsconfig to silence TypeScript 7.0 deprecation warning emitted by tsup DTS worker"
  - "Added passWithNoTests: true to vitest.config.ts so npm test exits 0 with no test files"
  - "Used process.env['LOG_LEVEL'] bracket notation in logger.ts for strict noUncheckedIndexedAccess compliance"
metrics:
  duration_minutes: 12
  completed_date: "2026-04-26"
  tasks_completed: 2
  tasks_total: 2
  files_created: 9
  files_modified: 0
---

# Phase 1 Plan 1: Project Scaffold and MCP Server Bootstrap Summary

**One-liner:** TypeScript MCP server scaffold with StdioServerTransport, pino stderr logger, tsup CJS+ESM dual build, Vitest, and ESLint no-console enforcement.

## What Was Built

A complete greenfield TypeScript project scaffold for the AutoGSD MCP server:

- **MCP server entry point** (`src/index.ts`): Process error handlers, async main() with StdioServerTransport connection
- **Server factory** (`src/server.ts`): `createServer()` returning a configured `McpServer` instance
- **Logger** (`src/lib/logger.ts`): pino instance writing exclusively to stderr (fd 2) — stdout reserved for MCP JSON-RPC
- **Build pipeline**: tsup producing CJS + ESM dual output with source maps and declaration files
- **TypeScript config**: strict mode, exactOptionalPropertyTypes, noUncheckedIndexedAccess, Node16 module resolution
- **ESLint config**: flat config format with `no-console: error` rule
- **Vitest config**: includes `.test.ts` and `.smoke.test.ts` patterns, `passWithNoTests: true`

## Verification Results

All 5 checks pass:

| Check | Result |
|-------|--------|
| `npm run typecheck` | Exit 0 |
| `npm run lint` | Exit 0 (no console.log in src/) |
| `npm run build` | Exit 0 — dist/index.js (ESM) + dist/index.cjs (CJS) + .d.ts |
| `npm test` | Exit 0 (no test files yet — passWithNoTests) |
| `dist/index.js` and `dist/index.cjs` exist | Confirmed |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] CJS output format incompatible with top-level await**
- **Found during:** Task 2 — first build attempt
- **Issue:** `src/index.ts` used top-level `await server.connect(transport)` — tsup's CJS bundler (esbuild) does not support top-level await in CJS output
- **Fix:** Wrapped server startup in `async function main()` with `void main()` call — fully equivalent behavior, CJS-compatible
- **Files modified:** `src/index.ts`
- **Commit:** 7207273

**2. [Rule 1 - Bug] TypeScript 7.0 deprecation warning breaks tsup DTS generation**
- **Found during:** Task 2 — first build attempt (DTS phase)
- **Issue:** tsup's internal DTS worker uses a tsconfig with `baseUrl` which TypeScript 5.5+ flags as deprecated, causing `error TS5101` and DTS build failure
- **Fix:** Added `"ignoreDeprecations": "6.0"` to project `tsconfig.json` to suppress the warning (per TypeScript's own recommendation in the error message)
- **Files modified:** `tsconfig.json`
- **Commit:** 7207273 (tsconfig change staged with Task 1 files, applied before Task 2 commit)

**3. [Rule 2 - Missing Critical Functionality] Vitest exits code 1 with no test files**
- **Found during:** Task 2 verification
- **Issue:** `vitest run` exits with code 1 when no test files are found — plan states "0 tests found is OK, should not error"
- **Fix:** Added `passWithNoTests: true` to `vitest.config.ts`
- **Files modified:** `vitest.config.ts`
- **Commit:** 4cfabdd

## Known Stubs

None — this plan creates infrastructure only. No data flows to UI.

## Threat Surface Scan

| Flag | File | Description |
|------|------|-------------|
| threat_flag: stdout-pollution | src/index.ts | `process.on("uncaughtException")` correctly routes to logger (stderr) — mitigated per T-01-02 |
| threat_flag: stdout-pollution | src/lib/logger.ts | pino configured with `dest: 2` (stderr) — mitigated per T-01-01 |

No new unplanned threat surface introduced.

## Self-Check: PASSED

| Item | Status |
|------|--------|
| package.json | FOUND |
| tsconfig.json | FOUND |
| tsup.config.ts | FOUND |
| vitest.config.ts | FOUND |
| eslint.config.mjs | FOUND |
| src/index.ts | FOUND |
| src/server.ts | FOUND |
| src/lib/logger.ts | FOUND |
| dist/index.js | FOUND |
| dist/index.cjs | FOUND |
| Commit 4cfabdd | FOUND |
| Commit 7207273 | FOUND |
