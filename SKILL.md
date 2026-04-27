# AutoGSD

Autonomous GSD execution — takes a project idea and builds it end-to-end with zero mid-run prompts. Reads GSD planning artifacts (ROADMAP.md, STATE.md, REQUIREMENTS.md), orchestrates subagent execution per phase, defers all user-testing items to a final report.

## Setup

Add to Claude Code's MCP config (`.claude/settings.json` or `~/.claude/claude_desktop_config.json`):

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

Build first: `npm run build` in the AutoGSD repo.

## Commands

### `/autogsd run <projectPath>`
Start a full lifecycle run. Reads ROADMAP.md, executes all phases in sequence, returns a `runId` immediately. Poll status to track progress.

Calls: `autogsd-run-full-lifecycle`

### `/autogsd run --gated <projectPath>`
Run with gated autonomy — pauses after each phase, returning `gatePaused: true`. Re-invoke to continue to the next phase.

Calls: `autogsd-run-full-lifecycle` with autonomy mode `gated`

### `/autogsd phase <projectPath> <phaseNumber>`
Execute a single phase. Finds an existing run for the project or creates one. Returns `runId` immediately.

Calls: `autogsd-run-phase`

### `/autogsd status <runId>`
Check run progress. Returns status, current phase, completed phases, and any deferred test items.

Calls: `autogsd-get-run-status`

### `/autogsd dry-run <projectPath>`
Preview what would execute — lists all phases from ROADMAP.md without creating state or invoking subagents.

Calls: `autogsd-dry-run`

## Autonomy Modes

| Mode | Behavior |
|------|----------|
| `full` (default) | Runs all phases to completion without interruption |
| `gated` | Pauses after each phase; caller re-invokes to continue |
| `manual` | Same as gated in v1; per-step control planned for v2 |

## Safety Caps

- **Wall-time cap:** Each phase has a configurable timeout (default: 10 minutes)
- **Max-continues:** Circuit breaker limits consecutive auto-continues per phase
- **Halt on error:** Non-recoverable errors stop the run immediately; state preserved for inspection

## Output

On completion, AutoGSD writes a final report to `.autogsd/runs/<runId>/report.md` containing:
- Phase-by-phase execution summary
- All deferred user-testing items grouped by phase
- Overall run status and timing
