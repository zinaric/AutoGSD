# Feature Landscape

**Domain:** Autonomous AI workflow orchestrator (MCP server + Claude Code skill for GSD)
**Researched:** 2026-04-26

---

## Table Stakes

Features users expect. Missing = product feels incomplete or unsafe.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Full lifecycle execution (idea → built project) | Core value prop; users want hands-off autopilot | High | Reads GSD artifacts: ROADMAP.md, STATE.md, REQUIREMENTS.md |
| Per-phase subagent isolation | Context bleed between phases corrupts outputs; industry standard for multi-agent systems | Medium | Each phase gets a fresh Claude subagent with scoped context |
| State persistence + idempotent resume | Runs take 30–90 min; crashes happen; users must be able to resume mid-run | Medium | JSON state files per run; phase completion flags |
| Safety caps (wall-time + continue limit) | Autonomous systems that loop forever are production blockers | Low | 30 min/phase wall-time, max 5 consecutive continues |
| Idle detection + auto-continue | GSD subagents stall waiting for user input; autopilot must unblock them | Medium | Timeout + pattern match on output triggers `continue` |
| Deferred user-testing collection | Mid-run prompts break autonomy; "please verify X" must be captured not surfaced | Medium | Write to JSONL; suppress during run |
| Final test/verification report | Users need to know what to manually verify after the run | Low | Group deferred items by phase with original GSD context |
| Auto-selection at GSD decision points | GSD asks "use option A or B?" — autopilot must choose the recommended path | Medium | Parse decision prompts; select recommended/default options |
| MCP tool interface | Enables reuse across any MCP-compatible client, not just Claude Code | Medium | `run-full-lifecycle`, `run-phase`, `get-run-status` tools |
| Claude Code skill (user-facing interface) | Primary UX layer — must be ergonomic for the target user | Low | Thin skill that invokes MCP tools; SKILL.md format |
| Phase execution mode (targeted runs) | Users with already-planned projects need to run individual phases | Low | Accepts phase name/number; re-uses existing state |

---

## Differentiators

Features that set this apart from generic orchestrators. Not expected, but high value.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| GSD artifact awareness | Reads ROADMAP.md / STATE.md natively — no config needed for GSD users | Low | Other orchestrators are generic; this is GSD-native |
| Phase summary accumulation | Main agent accumulates only summaries; full output stays in subagents — keeps context lean | Medium | Prevents context window exhaustion on long runs |
| TeammateIdle hook integration | Claude Code's native idle hook (`exit code 2`) is cleaner than polling/timeout loops | Low | Use `TeammateIdle` hook where available, fall back to pattern match |
| Run replay / dry-run mode | Show what phases would run and what decisions would be made before committing | Medium | High value for debugging and trust-building |
| Selective phase re-run | Re-run only failed or modified phases without re-executing earlier clean phases | Medium | State file tracks per-phase pass/fail + git SHA at completion |
| Cross-run diff report | Compare two run outputs to show what changed — useful when re-running after fixes | High | Defer to v2 |
| Configurable autonomy level | Let users set "confirm before phase X" thresholds — autonomy spectrum from full autopilot to gated | Medium | Maps to industry "human-in-the-loop / on-the-loop / out-of-loop" pattern |

---

## Anti-Features

Features to explicitly NOT build.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| GUI / web dashboard | Scope creep; target user lives in CLI/IDE | CLI + Claude Code skill is sufficient for v1 |
| Real-time streaming of phase output | Breaks subagent isolation model; floods main context | Surface only summaries; full logs written to disk |
| Multi-project parallel execution | Shared state and resource contention; high complexity, low early demand | Single project at a time; queue support is v2 |
| Modifying GSD source files | Fragile coupling; breaks on GSD updates | Read-only consumer of GSD artifacts; never write to GSD dirs |
| PTY/pexpect automation of Claude Code | Brittle on Windows; GSD is a skill not a CLI binary | Hybrid: read artifacts directly, dispatch own subagents |
| Built-in LLM model selection UI | Out of scope; MCP client (Claude Code) owns model config | Delegate model choice to the invoking client |
| Plugin/extension system | Premature abstraction; no known plugin demand for v1 | Hard-code GSD integration; generalize only when a second consumer exists |
| Automatic git push | Irreversible side effect; safety risk in autopilot context | Let GSD's own commit tooling handle commits; never push |

---

## Feature Dependencies

```
MCP tool interface
  └── Full lifecycle execution
        ├── GSD artifact awareness (reads ROADMAP.md, STATE.md)
        ├── Per-phase subagent isolation
        │     └── Phase summary accumulation
        ├── Auto-selection at GSD decision points
        ├── Idle detection + auto-continue
        ├── Deferred user-testing collection
        │     └── Final test/verification report
        ├── Safety caps
        └── State persistence + idempotent resume
              └── Selective phase re-run (differentiator)

Claude Code skill
  └── MCP tool interface (thin wrapper)

Phase execution mode
  └── State persistence (needs existing run state)
```

---

## MVP Recommendation

Prioritize (table stakes, in order):

1. State persistence + idempotent resume — foundational; everything else depends on it
2. Per-phase subagent isolation — correctness requirement
3. Safety caps — required before any autonomous run
4. Idle detection + auto-continue — unblocks GSD stalls
5. Deferred user-testing collection + final report — completes the autonomy contract
6. Auto-selection at GSD decision points — makes it truly hands-free
7. MCP tool interface + Claude Code skill — delivery vehicle

Defer:
- **Run replay / dry-run mode** — nice for trust-building but not blocking v1 correctness
- **Configurable autonomy level** — full autopilot is the only mode needed for v1
- **Selective phase re-run** — state persistence lays the groundwork; implement in v2
- **Cross-run diff report** — v2 feature

---

## Sources

- [AI Agents Orchestration 2026: The Production Blueprint](https://ranksquire.com/2026/04/21/ai-agents-orchestration-2026/)
- [Best practices for building agentic systems — InfoWorld](https://www.infoworld.com/article/4154570/best-practices-for-building-agentic-systems.html)
- [Claude Code as an Autonomous Agent: Advanced Workflows (2026)](https://www.sitepoint.com/claude-code-as-an-autonomous-agent-advanced-workflows-2026/)
- [Orchestrate teams of Claude Code sessions — Claude Code Docs](https://code.claude.com/docs/en/agent-teams)
- [Claude Code Subagents: The Complete Guide](https://medium.com/@sathishkraju/claude-code-subagents-the-complete-guide-to-ai-agent-delegation-d0a9aba419d0)
- [Five levels of AI coding agent autonomy — Swarmia](https://www.swarmia.com/blog/five-levels-ai-agent-autonomy/)
- [10 AI Orchestration Platform Options Compared for 2026 — Domo](https://www.domo.com/learn/article/best-ai-orchestration-platforms)
- [Unlocking exponential value with AI agent orchestration — Deloitte](https://www.deloitte.com/us/en/insights/industry/technology/technology-media-and-telecom-predictions/2026/ai-agent-orchestration.html)
- [VS Code 1.117: Agents Autopilot worktrees](https://thedotnetblog.com/posts/emiliano-montesdeoca/vscode-1-117-agents-autopilot-worktrees/)
