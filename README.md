# AutoGSD

Autonomous project execution for Claude Code -- zero prompts, full build

[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)
[![Version](https://img.shields.io/badge/version-0.1.0-blue.svg)](https://github.com/AutoGSD/autogsd)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.18.0-green)](https://nodejs.org)

---

## Features

One command takes a project idea and produces a fully built codebase with all user-testing items collected and presented at the end -- zero mid-run prompts.

AutoGSD is the execution engine that automates [GSD](https://github.com/AutoGSD/get-shit-done) workflows. GSD is the planning system; AutoGSD drives the build.

| Capability | Description |
|------------|-------------|
| **Full Lifecycle Execution** | From project idea to built codebase in one command -- reads GSD planning artifacts and executes every phase autonomously |
| **Gated Mode** | Pause between phases for human review before continuing -- full control without sacrificing automation |
| **Single Phase Execution** | Target and re-run a specific phase by number -- useful for iteration and recovery |
| **Dry-Run Preview** | See what phases would execute without making any changes -- inspect before committing |
| **Deferred Test Collection** | Captures "please verify" and "test this" markers throughout execution and presents them in a final report instead of interrupting mid-run |
| **Safety Caps** | Circuit breaker on repeated identical calls, wall-time limit per phase (default 10 min), and max consecutive continues -- prevents runaway loops |
| **Subagent Isolation** | Each phase runs in a fresh Claude context window via `claude-agent-sdk` -- only structured summaries return to the orchestrator, keeping main context clean |

---

## Quick Start

### Installation

```bash
git clone <repo-url>
cd autogsd
npm install
npm run build
```

### Setup

Add AutoGSD to your Claude Code MCP configuration (`.mcp.json` in your project root, or Claude Desktop config):

```json
{
  "mcpServers": {
    "autogsd": {
      "command": "node",
      "args": ["/absolute/path/to/autogsd/dist/index.cjs"]
    }
  }
}
```

Replace `/absolute/path/to/autogsd` with the actual path to your cloned repository.

### Usage Examples

```bash
# Full lifecycle -- execute all phases autonomously from start to finish
/autogsd run /path/to/project

# Single phase -- target and execute one specific phase
/autogsd phase /path/to/project 3

# Dry-run preview -- inspect what would execute without making changes
/autogsd dry-run /path/to/project
```

Additional modes:

```bash
# Gated mode -- pause between phases for human review
/autogsd run --gated /path/to/project

# Status check -- view current run state and progress
/autogsd status
```

---

## Architecture

AutoGSD is a three-layer system:

1. **Skill layer** (`SKILL.md`) -- Claude Code slash commands that translate user intent into MCP tool calls
2. **MCP Server layer** (`src/server.ts`) -- stdio transport server that exposes tools to Claude Code and orchestrates execution
3. **Subagent layer** (`claude-agent-sdk`) -- isolated per-phase agents with their own context window; only structured summaries return to the parent

AutoGSD reads GSD planning artifacts (ROADMAP.md, STATE.md, REQUIREMENTS.md) without modifying the GSD source. It owns execution state in `.autogsd/runs/<runId>/`.

```mermaid
flowchart TD
    A[Claude Code / SKILL.md] -->|skill command| B[AutoGSD MCP Server]
    B --> C{MCP Tool}
    C -->|run-full-lifecycle| D[Orchestrator]
    C -->|run-phase| D
    C -->|dry-run| E[Artifact Reader]
    D --> E
    E -->|reads| F[ROADMAP.md / STATE.md]
    D -->|per phase| G[Subagent - claude-agent-sdk]
    G -->|summary| D
    D --> H[State Writer]
    D --> I[Reporting]
    H --> J[.autogsd/runs/run-id/state.json]
    I --> K[.autogsd/runs/run-id/report.md]
```

### Internal Modules

| Module | Responsibility |
|--------|---------------|
| `src/artifacts/` | GSD artifact parsing -- reads and validates ROADMAP.md, STATE.md, REQUIREMENTS.md |
| `src/execution/` | PhaseExecutor, RunOrchestrator, idle detection -- core execution pipeline |
| `src/state/` | Atomic state persistence using write-then-rename for crash safety |
| `src/tools/` | MCP tool handlers -- `run-full-lifecycle`, `run-phase`, `get-run-status`, `dry-run` |
| `src/reporting/` | Deferred test capture and final report generation |
| `src/autonomy/` | Autonomy mode configuration (`full` / `gated` / `manual`) |
| `src/lib/` | Shared utilities |

---

## Configuration Reference

AutoGSD behavior is configured through the MCP tool call arguments. All options have safe defaults.

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| Autonomy mode | `"full" \| "gated" \| "manual"` | `"full"` | Controls execution flow: full autopilot, pause between phases for review, or manual step-by-step |
| Wall-time limit | number (minutes) | `10` | Maximum execution time per phase before abort -- prevents runaway phases |
| Max consecutive continues | number | `5` | Circuit breaker: abort phase after N consecutive identical continue calls -- prevents infinite loops |
| Output directory | path | `.autogsd/runs/<runId>/` | Where run state JSON and final report are written |

---

## Contributing

### Dev Setup

```bash
git clone <repo-url>
cd autogsd
npm install
npm run build    # tsup bundle (CJS + ESM)
npm run dev      # tsx dev runner -- no build step needed
npm test         # vitest
npm run lint     # eslint
npm run typecheck # tsc --noEmit
```

### Project Structure

```
src/
├── artifacts/    # GSD artifact parsing
├── autonomy/     # Autonomy mode config
├── execution/    # Phase executor + orchestrator
├── lib/          # Shared utilities
├── reporting/    # Deferred test capture + report gen
├── state/        # Atomic state persistence
├── tools/        # MCP tool handlers
├── index.ts      # Entry point
└── server.ts     # MCP server setup
```

### PR Process

1. Fork the repository
2. Create a feature branch: `git checkout -b feat/your-feature`
3. Implement your change with tests
4. Verify: `npm test && npm run lint && npm run typecheck`
5. Open a pull request with a clear description of what and why

---

## Project Status

| Version | Status | Description |
|---------|--------|-------------|
| v1.0 Core Engine | Complete | Full autonomous execution pipeline -- all 4 phases shipped |
| v1.1 GitHub README | Current | Project documentation (this file) |
| v2 | Planned | Cross-run diff reports, multi-project parallel execution, TeammateIdle hook integration, real-time progress streaming |

---

## License

This project is licensed under the [ISC License](LICENSE).
