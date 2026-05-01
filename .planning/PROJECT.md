# AutoGSD

## What This Is

A Claude Code skill backed by a TypeScript MCP server that runs GSD (Get Shit Done) autonomously — full autopilot from idea to built project. It reads GSD's planning artifacts (ROADMAP.md, STATE.md, REQUIREMENTS.md), owns its own execution engine with per-phase subagent isolation, defers all user-testing prompts to a final report, and enforces safety caps to prevent runaway loops.

## Current State

**v1.0** — Core MCP server + execution engine shipped (Phases 1-4)
**v1.1** — GitHub README shipped (2026-05-01): complete README.md with branding, features, architecture diagram, installation, usage examples, config reference, and contributing guidelines

<details>
<summary>v1.1 Milestone Details</summary>

**Goal:** Create a full showcase README.md for the AutoGSD GitHub repo
**Archive:** [v1.1-ROADMAP.md](milestones/v1.1-ROADMAP.md)
</details>

## Core Value

One command takes a project idea and produces a fully built codebase with all user-testing items collected and presented at the end — zero mid-run prompts.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] MCP server (TypeScript) exposes tools for full-lifecycle and targeted phase runs
- [ ] Claude Code skill provides the user interface, invoking MCP tools
- [ ] Hybrid engine: reads GSD planning artifacts, dispatches its own execution subagents
- [ ] Auto-selects recommended options at GSD decision points
- [ ] Idle detection: timeout + pattern match triggers `continue`
- [ ] Deferred user-testing: captures "please verify" / "test this" markers to JSONL, never surfaces mid-run
- [ ] Per-phase context isolation via fresh subagents
- [ ] Safety caps: max wall-time per phase (30 min), max consecutive continues (5)
- [ ] State persistence: run state in JSON files for idempotent resume
- [ ] Final report groups deferred tests by phase with original GSD context
- [ ] Full lifecycle mode: idea → project init → plan → execute all phases → report
- [ ] Phase execution mode: run specific phases on already-planned projects

### Out of Scope

- GUI or web dashboard — CLI/skill only for v1
- Modifying GSD's own skill files — read-only consumer of GSD artifacts
- Real-time streaming of phase output to user — subagents run silently
- Multi-project parallel execution — one project at a time for v1

## Context

- User is a heavy GSD user experiencing manual friction with prompt-answering and wants hands-off autonomous execution
- GSD is a Claude Code skill framework (not a standalone CLI) — commands like `/gsd-execute-phase` run inside Claude Code sessions
- The pexpect/PTY approach from the original spec needs rethinking since GSD isn't a CLI binary; the hybrid approach reads artifacts directly and orchestrates via subagents
- GSD's Node.js tooling (`gsd-tools.cjs`) provides utilities for state management, commits, and config
- Must work as MCP server so any MCP-compatible client can drive it, with a Claude Code skill as the primary interface
- Windows is the primary development environment

## Constraints

- **Stack**: TypeScript MCP server + Claude Code skill (SKILL.md)
- **Compatibility**: Must consume GSD planning artifacts without modifying GSD source
- **Platform**: Cross-platform (primary: Windows), MCP protocol ensures portability
- **Validation**: All 6 checks from the original spec must pass before declaring complete
- **Safety**: No infinite loops, enforced timeouts, max-continue caps

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| MCP + skill hybrid over pure skill | MCP makes the engine reusable across clients; skill provides UX | — Pending |
| TypeScript over Python | Matches GSD's Node.js ecosystem; MCP SDK available | — Pending |
| Read GSD artifacts, own execution | Avoids fragile PTY automation of Claude Code sessions | — Pending |
| Subagent-per-phase isolation | Clean context per phase, main agent accumulates only summaries | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-05-01 after milestone v1.1 completion*
