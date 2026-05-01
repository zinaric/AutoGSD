# Requirements: AutoGSD

**Defined:** 2026-04-26
**Core Value:** One command takes a project idea and produces a fully built codebase with all user-testing items collected and presented at the end — zero mid-run prompts.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### State & Persistence

- [x] **STATE-01**: Run state persists to JSON files after every phase transition
- [x] **STATE-02**: Re-invocation on a partial run resumes from the next incomplete phase
- [x] **STATE-03**: State writes are atomic (write-then-rename) to prevent corruption
- [x] **STATE-04**: Each run gets a unique state file (`state/run-{timestamp}.json`)

### Subagent Isolation

- [x] **ISOL-01**: Each phase executes in a fresh Claude subagent with isolated context
- [x] **ISOL-02**: Only structured summaries return to the main orchestrator (not raw output)
- [x] **ISOL-03**: Phase summary includes: phase name, status, deferred tests, errors, summary text

### Safety

- [ ] **SAFE-01**: Max wall-time per phase enforced (default 30 min, configurable)
- [x] **SAFE-02**: Max consecutive `continue` sends enforced (default 5, configurable)
- [ ] **SAFE-03**: Exceeding safety cap aborts phase with diagnostic message
- [x] **SAFE-04**: Circuit breaker on repeated identical subagent calls
- [x] **SAFE-05**: Non-recoverable error in any phase halts the run and surfaces diagnostic

### Execution Engine

- [x] **EXEC-01**: Full lifecycle mode: idea → project init → plan → execute all phases → report
- [x] **EXEC-02**: User can auto-select recommended options at GSD decision points
- [x] **EXEC-03**: Idle detection via timeout (default 30s) + pattern match triggers auto-continue
- [x] **EXEC-04**: GSD artifact reader parses ROADMAP.md, STATE.md, REQUIREMENTS.md natively
- [x] **EXEC-05**: Phase discovery extracts phase list from ROADMAP.md
- [x] **EXEC-06**: Selective phase re-run: re-run only failed or specified phases without re-executing earlier clean phases

### Deferred Testing

- [x] **TEST-01**: Testing markers ("please verify", "test this", "manually check", "confirm that") captured to JSONL
- [x] **TEST-02**: Deferred test items include: phase, instruction, timestamp, GSD context
- [x] **TEST-03**: Testing prompts never surface to user during execution
- [x] **TEST-04**: Final report groups deferred tests by phase, numbered sequentially

### Delivery

- [x] **DLVR-01**: MCP server exposes `run-full-lifecycle` tool
- [x] **DLVR-02**: MCP server exposes `run-phase` tool for targeted execution
- [x] **DLVR-03**: MCP server exposes `get-run-status` tool for progress queries
- [x] **DLVR-04**: Claude Code skill (SKILL.md) provides user-facing interface invoking MCP tools
- [x] **DLVR-05**: MCP server uses stdio transport
- [x] **DLVR-06**: Dry-run mode previews what phases would run and decisions that would be made

### Autonomy Configuration

- [x] **AUTO-01**: User can set autonomy level: full autopilot, gated (confirm at phase boundaries), or manual
- [x] **AUTO-02**: Default autonomy level is full autopilot
- [x] **AUTO-03**: Gated mode pauses between phases and presents phase summary before continuing

## v1.1 Requirements

Requirements for GitHub README. Each maps to roadmap phases.

### Branding

- [x] **BRAND-01**: README opens with project name and one-line tagline
- [x] **BRAND-02**: README displays license, build status, and version badges

### Features

- [x] **FEAT-01**: README lists key capabilities with brief descriptions
- [x] **FEAT-02**: README highlights core value proposition (zero-prompt autonomous execution)

### Architecture

- [x] **ARCH-01**: README includes architecture overview explaining MCP server + skill + subagent model
- [x] **ARCH-02**: README contains a visual diagram or structured breakdown of component flow

### Usage

- [x] **USE-01**: README provides installation and setup instructions
- [x] **USE-02**: README shows usage examples for full lifecycle and single phase modes
- [x] **USE-03**: README includes configuration reference table with options and defaults

### Community

- [x] **COMM-01**: README contains contributing guidelines (dev setup, PR process)
- [x] **COMM-02**: README declares project license
- [x] **COMM-03**: README shows project status and future roadmap highlights

## v2 Requirements

### Advanced Features

- **ADV-01**: Cross-run diff report comparing two run outputs
- **ADV-02**: Multi-project parallel execution with queue support
- **ADV-03**: TeammateIdle hook integration as cleaner idle detection
- **ADV-04**: Real-time progress streaming to external dashboards

## Out of Scope

| Feature | Reason |
|---------|--------|
| GUI / web dashboard | Target user lives in CLI/IDE; skill interface sufficient |
| PTY/pexpect automation of Claude Code | GSD is a skill framework, not a CLI binary; hybrid approach instead |
| Real-time streaming of phase output | Breaks subagent isolation; summaries only |
| Modifying GSD source files | Read-only consumer; avoid fragile coupling |
| Automatic git push | Irreversible side effect; safety risk in autopilot |
| Plugin/extension system | Premature abstraction; no demand for v1 |
| Built-in LLM model selection | MCP client owns model config |
| Mobile app | CLI-only for foreseeable future |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| STATE-01 | Phase 1 | Complete |
| STATE-02 | Phase 1 | Complete |
| STATE-03 | Phase 1 | Complete |
| STATE-04 | Phase 1 | Complete |
| EXEC-04 | Phase 1 | Complete |
| EXEC-05 | Phase 1 | Complete |
| DLVR-05 | Phase 1 | Complete |
| ISOL-01 | Phase 2 | Complete |
| ISOL-02 | Phase 2 | Complete |
| ISOL-03 | Phase 2 | Complete |
| SAFE-01 | Phase 2 | Pending |
| SAFE-02 | Phase 2 | Complete |
| SAFE-03 | Phase 2 | Pending |
| SAFE-04 | Phase 2 | Complete |
| SAFE-05 | Phase 2 | Complete |
| EXEC-01 | Phase 3 | Complete |
| EXEC-02 | Phase 3 | Complete |
| EXEC-03 | Phase 3 | Complete |
| EXEC-06 | Phase 3 | Complete |
| TEST-01 | Phase 3 | Complete |
| TEST-02 | Phase 3 | Complete |
| TEST-03 | Phase 3 | Complete |
| TEST-04 | Phase 3 | Complete |
| DLVR-01 | Phase 4 | Complete |
| DLVR-02 | Phase 4 | Complete |
| DLVR-03 | Phase 4 | Complete |
| DLVR-04 | Phase 4 | Complete |
| DLVR-06 | Phase 4 | Complete |
| AUTO-01 | Phase 4 | Complete |
| AUTO-02 | Phase 4 | Complete |
| AUTO-03 | Phase 4 | Complete |
| BRAND-01 | Phase 5 | Complete |
| BRAND-02 | Phase 5 | Complete |
| FEAT-01 | Phase 5 | Complete |
| FEAT-02 | Phase 5 | Complete |
| ARCH-01 | Phase 5 | Complete |
| ARCH-02 | Phase 5 | Complete |
| USE-01 | Phase 5 | Complete |
| USE-02 | Phase 5 | Complete |
| USE-03 | Phase 5 | Complete |
| COMM-01 | Phase 5 | Complete |
| COMM-02 | Phase 5 | Complete |
| COMM-03 | Phase 5 | Complete |

**v1 Coverage:**
- v1 requirements: 31 total
- Mapped to phases: 31
- Unmapped: 0

**v1.1 Coverage:**
- v1.1 requirements: 12 total
- Mapped to phases: 12
- Unmapped: 0 ✓

---
*Requirements defined: 2026-04-26*
*Last updated: 2026-05-01 after v1.1 roadmap creation*
