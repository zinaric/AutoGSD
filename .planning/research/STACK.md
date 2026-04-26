# Technology Stack

**Project:** AutoGSD — Autonomous GSD Execution Engine
**Researched:** 2026-04-26
**Overall confidence:** HIGH (all versions verified against npm/official docs)

## Recommended Stack

### MCP Server Layer

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `@modelcontextprotocol/sdk` | `^1.29.0` | MCP server runtime, tool registration, stdio/HTTP transport | Official Anthropic SDK; v1.x is the stable production line — v2 is pre-alpha, do not use yet |
| TypeScript | `^5.5` | Language | Required by Zod 4; strict typing catches protocol edge cases at compile time |
| Node.js | `>=22.18.0` | Runtime | Built-in type stripping (no build step in dev); LTS with ESM maturity |
| `tsup` | `^8.x` | Build | Bundles to CJS+ESM for distribution; faster than tsc alone; used by MCP SDK itself |
| `tsx` | `^4.x` | Dev runner | Zero-config TS execution in dev (`tsx src/index.ts`); replaces ts-node |

### Subagent Orchestration Layer

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `@anthropic-ai/claude-agent-sdk` | `^0.2.119` | Spawn isolated subagents per phase | Purpose-built for this: each subagent gets its own context window; only final message returns to parent; inline `agents` option means no filesystem config needed |

**Critical note:** This was renamed from `claude-code-sdk` to `claude-agent-sdk` in September 2025. The npm package is `@anthropic-ai/claude-agent-sdk`. Do not use the old package name.

### Validation & Schema

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `zod` | `^4.3.6` | MCP tool input validation, state schema enforcement | Zod 4 is 14x faster than v3, 57% smaller bundle; MCP community has standardized on Zod for tool schemas; required for type-safe GSD artifact parsing |

### State Persistence

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Node.js `fs/promises` | built-in | Read/write JSON run-state files | No external dependency needed; state is local-process-scoped; run state lives in `.autogsd/runs/<run-id>.json` alongside GSD artifacts |

JSON files are the correct choice here (not a database) because: single-user, single-project-at-a-time, state must be human-readable for debugging, and the GSD ecosystem already uses JSON/JSONL files (`gsd-tools.cjs` pattern).

### Logging

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `pino` | `^9.x` | Structured logging | **CRITICAL:** stdio MCP servers must never write to stdout — pino logs to stderr or file; JSON in production, pretty-printed in dev |

### Transport

| Mode | Transport | When |
|------|-----------|------|
| Local Claude Code skill | `StdioServerTransport` | Primary — client spawns server as child process |
| Remote/multi-client | `StreamableHTTPServerTransport` | Future v2 if needed; SSE is deprecated as of MCP spec 2025-03-26 |

Use stdio for v1. Streamable HTTP only if the server needs to serve multiple clients simultaneously — not required for the Claude Code skill use case.

## Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@anthropic-ai/sdk` | `^0.x` | Direct Anthropic API calls if needed outside agent SDK | Only if claude-agent-sdk doesn't expose something needed |
| `p-queue` | `^8.x` | Concurrency control for subagent dispatch | Use when phase fan-out is added; not required for v1 serial execution |

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Runtime | Node.js 22 | Bun | MCP SDK officially supports Bun, but Windows support is still rough and project runs primarily on Windows |
| Validation | Zod 4 | Zod 3 | Zod 3 still works but is 14x slower and larger; no reason to stay on v3 for new projects |
| Build | tsup | tsc only | tsc alone doesn't bundle — tsup wraps esbuild for fast single-file output that ships in Claude Code skill |
| State | JSON files | SQLite (better-sqlite3) | Overkill for single-user, adds native binary dependency; JSON is sufficient and matches GSD tooling conventions |
| Subagents | claude-agent-sdk | Direct Anthropic API | Direct API doesn't provide Claude Code tools (Read, Write, Bash, Glob, Grep); agent SDK bundles a native binary with all 14+ built-in tools |
| Transport | stdio | SSE | SSE deprecated in MCP spec March 2025; Streamable HTTP is the replacement but overkill for local-only v1 |

## Installation

```bash
# Runtime dependencies
npm install @modelcontextprotocol/sdk @anthropic-ai/claude-agent-sdk zod pino

# Dev dependencies
npm install -D typescript tsx tsup @types/node
```

## tsconfig.json Requirements

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "target": "ES2022",
    "strict": true,
    "outDir": "dist"
  }
}
```

`NodeNext` is required — the MCP SDK uses ESM with `.js` extensions in imports, which breaks `CommonJS` module resolution.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| `@modelcontextprotocol/sdk` v1.29.0 | HIGH | Verified npm; v2 is pre-alpha — avoid |
| `@anthropic-ai/claude-agent-sdk` v0.2.119 | HIGH | Verified npm; published 2 days ago |
| Zod 4.3.6 | HIGH | Verified npm; GA since July 2025 |
| stdio transport for v1 | HIGH | Official MCP docs recommendation for local child-process servers |
| JSON file state persistence | MEDIUM | Matches GSD conventions; adequate for single-user; would need SQLite for multi-concurrent runs |
| tsup for build | MEDIUM | Community standard for MCP servers; not MCP-officially mandated |

## Sources

- [@modelcontextprotocol/sdk npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
- [MCP TypeScript SDK GitHub](https://github.com/modelcontextprotocol/typescript-sdk)
- [@anthropic-ai/claude-agent-sdk npm](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk)
- [Claude Agent SDK overview](https://platform.claude.com/docs/en/agent-sdk/overview)
- [Claude Agent SDK subagents](https://platform.claude.com/docs/en/agent-sdk/subagents)
- [Claude Agent SDK TypeScript reference](https://platform.claude.com/docs/en/agent-sdk/typescript)
- [Zod v4 release notes](https://zod.dev/v4)
- [MCP build server guide](https://modelcontextprotocol.io/docs/develop/build-server)
