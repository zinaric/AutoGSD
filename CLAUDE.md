<!-- GSD:project-start source:PROJECT.md -->
## Project

**AutoGSD**

A Claude Code skill backed by a TypeScript MCP server that runs GSD (Get Shit Done) autonomously — full autopilot from idea to built project. It reads GSD's planning artifacts (ROADMAP.md, STATE.md, REQUIREMENTS.md), owns its own execution engine with per-phase subagent isolation, defers all user-testing prompts to a final report, and enforces safety caps to prevent runaway loops.

**Core Value:** One command takes a project idea and produces a fully built codebase with all user-testing items collected and presented at the end — zero mid-run prompts.

### Constraints

- **Stack**: TypeScript MCP server + Claude Code skill (SKILL.md)
- **Compatibility**: Must consume GSD planning artifacts without modifying GSD source
- **Platform**: Cross-platform (primary: Windows), MCP protocol ensures portability
- **Validation**: All 6 checks from the original spec must pass before declaring complete
- **Safety**: No infinite loops, enforced timeouts, max-continue caps
<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->
## Technology Stack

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
### Validation & Schema
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `zod` | `^4.3.6` | MCP tool input validation, state schema enforcement | Zod 4 is 14x faster than v3, 57% smaller bundle; MCP community has standardized on Zod for tool schemas; required for type-safe GSD artifact parsing |
### State Persistence
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Node.js `fs/promises` | built-in | Read/write JSON run-state files | No external dependency needed; state is local-process-scoped; run state lives in `.autogsd/runs/<run-id>.json` alongside GSD artifacts |
### Logging
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| `pino` | `^9.x` | Structured logging | **CRITICAL:** stdio MCP servers must never write to stdout — pino logs to stderr or file; JSON in production, pretty-printed in dev |
### Transport
| Mode | Transport | When |
|------|-----------|------|
| Local Claude Code skill | `StdioServerTransport` | Primary — client spawns server as child process |
| Remote/multi-client | `StreamableHTTPServerTransport` | Future v2 if needed; SSE is deprecated as of MCP spec 2025-03-26 |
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
# Runtime dependencies
# Dev dependencies
## tsconfig.json Requirements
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
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, or `.github/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
