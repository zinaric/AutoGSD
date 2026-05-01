# Phase 5: GitHub README - Context

**Gathered:** 2026-05-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Create a complete README.md for the AutoGSD GitHub repository that serves as the primary entry point for developers discovering, installing, configuring, and contributing to the project. Covers 12 requirements: BRAND-01/02, FEAT-01/02, ARCH-01/02, USE-01/02/03, COMM-01/02/03.

</domain>

<decisions>
## Implementation Decisions

### Branding & Tone
- Tagline: "Autonomous project execution for Claude Code — zero prompts, full build" — concise, benefit-driven
- Badge row: License + npm version + Node.js version — standard OSS triple
- Writing tone: Technical-professional, developer-to-developer — matches the audience (Claude Code power users)
- Positioning: "AutoGSD automates GSD workflows" — GSD is the planning system, AutoGSD is the execution engine

### Architecture Visualization
- Diagram format: Mermaid flowchart — renders natively on GitHub, no image files needed
- Architecture depth: 3-layer overview (Skill → MCP Server → Subagents) — matches actual architecture without overwhelming
- Internal modules: Group by domain (artifacts, execution, state, tools, reporting) — matches src/ structure
- Data flow: Show command → MCP tool → orchestrator → subagent → state pipeline

### Usage & Structure
- Section order: Hero → Features → Quick Start → Architecture → Config Reference → Contributing → License
- Usage examples: 3 examples covering full lifecycle, single phase, and dry-run (maps to the 3 MCP tools)
- Config reference: Table with option, type, default, description columns — scannable, standard
- Contributing: Dev setup + PR process + project structure pointer — enough to get started

### Claude's Discretion
- Exact wording of feature descriptions
- Mermaid diagram layout and styling choices
- Code block formatting and syntax highlighting language tags
- Any additional sub-sections within the agreed structure

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `SKILL.md` — existing user-facing command documentation (5 commands: run, run --gated, phase, status, dry-run)
- `package.json` — project metadata, version, dependencies
- `.mcp.json` — MCP server configuration reference

### Established Patterns
- Source organized by domain: `src/artifacts/`, `src/execution/`, `src/state/`, `src/tools/`, `src/reporting/`
- MCP server entry point: `src/server.ts` → `src/index.ts`
- 3 MCP tools exposed: `run-full-lifecycle`, `run-phase`, `get-run-status`, plus `dry-run`
- Safety: circuit breaker, idle detector, deferred test capture
- Autonomy config: `src/autonomy/config.ts`

### Integration Points
- README.md goes in repo root (does not exist yet)
- No LICENSE file exists yet — needs to be addressed or noted
- No CI/CD pipeline exists — build status badge may need placeholder or omission

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches within the agreed structure and tone.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>
