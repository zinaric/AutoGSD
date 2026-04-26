---
status: findings
phase: 02-safety-isolation
files_reviewed: 6
findings: 5
date: 2026-04-26
---

# Phase 02: Code Review Report

**Reviewed:** 2026-04-26
**Depth:** standard
**Files Reviewed:** 6
**Status:** issues_found

## Summary

Six files were reviewed covering the circuit breaker, custom errors, phase-summary schema, phase executor, run orchestrator, and state manager. No security vulnerabilities or data-loss bugs were found. There are two logic bugs (one medium severity, one low), two code quality warnings, and one info item.

---

## Medium Issues

### MD-01: Circuit breaker fires one call too late

**File:** `src/execution/circuit-breaker.ts:17`

**Issue:** The count starts at `1` when a new hash is first seen, then increments on subsequent identical calls. The `>= this.max` check therefore trips on the **(max)th duplicate**, meaning `max = 5` allows 5 identical calls before aborting — but the intent expressed in the error message is "5 consecutive identical calls". The breaker should trip after **4 repeats** (5th call is the breach), which is already correct by count, but the off-by-one becomes visible when `max = 1`: setting `max = 1` allows one call through before throwing on the second, rather than throwing immediately. The initialisation `this.count = 1` on a brand-new hash means the very first call is silently counted as one use, making the effective window `max - 1` repeats.

If the desired semantic is "throw when the same prompt appears max or more times in a row", the fix is straightforward — start count at 1 on reset and throw when `this.count > this.max`:

```typescript
check(prompt: string): void {
  const hash = createHash("sha256").update(prompt).digest("hex");
  if (hash === this.lastHash) {
    this.count++;
  } else {
    this.lastHash = hash;
    this.count = 1;
  }
  if (this.count >= this.max) {
    throw new PhaseAbortedError(
      `Circuit breaker: ${this.count} consecutive identical subagent calls (max ${this.max})`
    );
  }
}
```

This consolidates the throw path, keeps the semantics consistent, and makes `max = 1` throw on the very first call.

---

### MD-02: `findNextIncompletePhase` resumes a `running` phase without resetting its state

**File:** `src/state/manager.ts:56`

**Issue:** The method returns a phase whose status is `"running"`. This can only happen if the process was killed mid-phase and the state file was left with `status: "running"`. When the orchestrator resumes, `PhaseExecutor.run` does **not** reset the phase to `"pending"` before re-dispatching — it calls `transitionPhase(..., "running", { startedAt: ... })` again, which overwrites `startedAt` but keeps any stale `error` or `completedAt` field from a previous partial write.

More critically, the circuit breaker receives the same prompt for the resumed phase, incrementing toward the cap even though this is a legitimate resume.

**Fix:** Either (a) reset `"running"` phases to `"pending"` at run startup before entering the loop, or (b) exclude `"running"` from `findNextIncompletePhase` and add explicit crash-recovery logic. Option (a) is simpler:

```typescript
// In RunOrchestrator.run(), before the while loop:
state = resetStalledPhases(state);
await this.stateManager.writeState(state);

// helper
function resetStalledPhases(state: RunState): RunState {
  return {
    ...state,
    phases: state.phases.map((p) =>
      p.status === "running" ? { ...p, status: "pending", error: undefined, completedAt: undefined } : p
    ),
  };
}
```

---

## Warnings

### WR-01: `PhaseAbortedError` is rethrown but guard is never reset after abort

**File:** `src/execution/phase-executor.ts:140-141`

**Issue:** When a `PhaseAbortedError` is thrown (circuit breaker fired), the catch block rethrows it without calling `this.guard.reset()`. The guard instance lives on the `PhaseExecutor`, which is reused across phases by `RunOrchestrator`. If the caller catches the error and retries the same executor instance (possible in tests or future retry logic), the guard state is stale and will fire again immediately on the first call.

**Fix:** Call `this.guard.reset()` before rethrowing, or reset in `finally`:

```typescript
} finally {
  clearTimeout(timer);
  if (err instanceof PhaseAbortedError) {
    this.guard.reset(); // ensure guard is clean if caller retries
  }
}
```

---

### WR-02: Wall-time abort does not distinguish timeout from other `AbortController` triggers

**File:** `src/execution/phase-executor.ts:128-131`

**Issue:** `isAborted` is checked via `controller.signal.aborted`. The `AbortController` is created locally and only triggered by the timeout, so this is currently safe. However the `controller` is passed directly into `query(...)` as `abortController`. If the agent SDK internally calls `controller.abort()` for its own reasons (SDK-level error, cancelled stream), `isAborted` will be `true` and the error message will incorrectly say "wall-time cap exceeded" even though it was not a timeout.

**Fix:** Use a flag instead of relying solely on `signal.aborted`:

```typescript
let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  controller.abort(new Error("wall-time cap exceeded"));
}, this.config.wallTimeMs);

// In catch:
const diagnostic = timedOut
  ? `Phase aborted: wall-time cap exceeded (${this.config.wallTimeMs / 60000}min)`
  : (err instanceof Error ? err.message : String(err));
```

---

## Info

### IN-01: `errors.ts` — `Error` prototype chain not restored

**File:** `src/execution/errors.ts:1-23`

**Issue:** Both custom error classes extend `Error` and set `this.name`, but do not call `Object.setPrototypeOf(this, new.target.prototype)`. In TypeScript compiled to ES5/CommonJS targets, `instanceof` checks for subclasses of `Error` can silently fail because the prototype chain is not correctly wired. The project targets Node 22 with ESM, which uses native ES2022+ class semantics, so `instanceof` is currently reliable. Adding the fix is a one-liner that costs nothing and guards against future tsconfig changes:

```typescript
constructor(message: string, phaseIndex?: number) {
  super(message);
  Object.setPrototypeOf(this, new.target.prototype);
  this.name = "PhaseAbortedError";
  ...
}
```

---

_Reviewed: 2026-04-26_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
