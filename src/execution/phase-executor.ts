import { query } from "@anthropic-ai/claude-agent-sdk";
import type { SDKResultSuccess } from "@anthropic-ai/claude-agent-sdk";
import type { StateManager } from "../state/manager.js";
import type { RunState, PhaseStatus } from "../state/types.js";
import { PhaseSummarySchema, PHASE_SUMMARY_JSON_SCHEMA } from "./summary-schema.js";
import { ConsecutiveCallGuard } from "./circuit-breaker.js";
import { PhaseAbortedError, RunHaltError } from "./errors.js";
import { logger } from "../lib/logger.js";
import { IdleDetector } from "./idle-detector.js";
import { DeferredTestCapture } from "./deferred-test-capture.js";
import { DeferredTestWriter } from "../reporting/deferred-test-writer.js";
import path from "path";

export interface SafetyConfig {
  wallTimeMs: number;   // default: 30 * 60 * 1000 (30 min)
  maxContinues: number; // default: 5
  maxTurns: number;     // default: 50
  idleTimeoutMs: number; // default: 30 * 1000 (30 sec)
}

export const DEFAULT_SAFETY_CONFIG: SafetyConfig = {
  wallTimeMs: 30 * 60 * 1000,
  maxContinues: 5,
  maxTurns: 50,
  idleTimeoutMs: 30 * 1000,
};

function buildScopedPrompt(phase: { number: number; name: string }, projectPath: string): string {
  return `You are executing phase ${phase.number} (${phase.name}) of an AutoGSD run.
Project path: ${projectPath}
Read the project's ROADMAP.md, REQUIREMENTS.md, and STATE.md to understand your task.
Execute the phase according to the GSD workflow. Return a structured summary when complete.`;
}

async function transitionPhase(
  stateManager: StateManager,
  state: RunState,
  phaseIndex: number,
  newStatus: PhaseStatus,
  patch: Partial<RunState["phases"][number]> = {}
): Promise<RunState> {
  const now = new Date().toISOString();
  const updated: RunState = {
    ...state,
    updatedAt: now,
    phases: state.phases.map((p, i) =>
      i === phaseIndex ? { ...p, status: newStatus, ...patch } : p
    ),
  };
  await stateManager.writeState(updated);
  return updated;
}

export class PhaseExecutor {
  private readonly stateManager: StateManager;
  private readonly config: SafetyConfig;
  private readonly guard: ConsecutiveCallGuard;

  constructor(stateManager: StateManager, config: Partial<SafetyConfig> = {}) {
    this.stateManager = stateManager;
    this.config = { ...DEFAULT_SAFETY_CONFIG, ...config };
    this.guard = new ConsecutiveCallGuard(this.config.maxContinues);
  }

  async run(phaseIndex: number, state: RunState): Promise<RunState> {
    const phase = state.phases[phaseIndex];
    if (phase === undefined) {
      throw new RunHaltError(
        `Phase index ${phaseIndex} out of bounds (${state.phases.length} phases)`,
        phaseIndex,
        state
      );
    }

    const initialPrompt = buildScopedPrompt(phase, state.projectPath);

    // SAFE-02/SAFE-04: Check circuit breaker before dispatch
    this.guard.check(initialPrompt);

    // Transition PENDING -> RUNNING
    state = await transitionPhase(this.stateManager, state, phaseIndex, "running", {
      startedAt: new Date().toISOString(),
    });
    logger.info({ runId: state.runId, phaseIndex }, "Phase transition: PENDING -> RUNNING");

    const wallController = new AbortController();
    const timer = setTimeout(
      () => wallController.abort(new Error("wall-time cap exceeded")),
      this.config.wallTimeMs
    );

    // DeferredTestCapture writes to the run directory
    const runDir = path.join(".autogsd", "runs", state.runId);
    const writer = new DeferredTestWriter(path.join(runDir, "deferred-tests.jsonl"));
    const capture = new DeferredTestCapture(writer);

    try {
      let resultMessage: SDKResultSuccess | undefined;
      let continueCount = 0;
      let currentPrompt = initialPrompt;

      while (!resultMessage) {
        // SAFE-02/SAFE-04: Check circuit breaker before each dispatch
        if (currentPrompt !== initialPrompt) {
          this.guard.check(currentPrompt);
        }

        // Fresh AbortController per query invocation; wall-time timer fires on wallController
        const queryController = new AbortController();
        // Propagate wall-time abort into query controller
        wallController.signal.addEventListener("abort", () => {
          queryController.abort(wallController.signal.reason);
        }, { once: true });

        let idleFired = false;
        const idleDetector = new IdleDetector(this.config.idleTimeoutMs, () => {
          // On idle: signal this query to abort so outer loop re-invokes with "continue"
          logger.info({ runId: state.runId, phaseIndex, continueCount }, "Idle detected -- triggering auto-continue");
          idleFired = true;
          queryController.abort();
        });

        try {
          for await (const message of query({
            prompt: currentPrompt,
            options: {
              abortController: queryController,
              outputFormat: { type: "json_schema", schema: PHASE_SUMMARY_JSON_SCHEMA },
              maxTurns: this.config.maxTurns,
            },
          })) {
            // Scan assistant text for idle patterns and deferred test capture
            // SDK message.type === "assistant" carries content blocks with text
            if (message.type === "assistant" && Array.isArray((message as { content?: unknown[] }).content)) {
              for (const block of (message as { content: Array<{ type: string; text?: string }> }).content) {
                if (block.type === "text" && typeof block.text === "string") {
                  idleDetector.onOutput(block.text);
                  await capture.scan(block.text, phase.name, `Phase ${phase.number}`);
                }
              }
            }

            if (message.type === "result" && message.subtype === "success") {
              resultMessage = message as SDKResultSuccess;
            }
          }
        } catch (err: unknown) {
          // If the abort was triggered by idle detection, re-invoke with "continue"
          if (idleFired) {
            continueCount++;
            if (continueCount > this.config.maxContinues) {
              idleDetector.dispose();
              throw new PhaseAbortedError(
                phaseIndex,
                `Auto-continue limit exceeded (${this.config.maxContinues})`
              );
            }
            currentPrompt = "continue";
            idleDetector.dispose();
            continue; // re-enter the while loop with new prompt
          }
          // Not an idle abort -- re-throw
          idleDetector.dispose();
          throw err;
        } finally {
          idleDetector.dispose();
        }

        // If we reach here without resultMessage and without idle abort, stream ended without result
        if (!resultMessage) {
          break;
        }
      }

      const raw = resultMessage?.structured_output;
      const parsed = PhaseSummarySchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(
          `Subagent did not return valid structured summary: ${parsed.error.issues.map((i) => i.message).join("; ")}`
        );
      }

      const newStatus: PhaseStatus = parsed.data.status === "done" ? "complete" : "failed";
      const patch: Partial<RunState["phases"][number]> = {
        completedAt: new Date().toISOString(),
      };
      if (parsed.data.errors.length > 0) {
        patch.error = parsed.data.errors.join("; ");
      }

      state = await transitionPhase(this.stateManager, state, phaseIndex, newStatus, patch);
      logger.info({ runId: state.runId, phaseIndex, status: newStatus }, "Phase completed");

      // Merge deferred tests and persist
      state = { ...state, deferredTests: [...state.deferredTests, ...parsed.data.deferred_tests] };
      await this.stateManager.writeState(state);

      this.guard.reset();
      return state;
    } catch (err: unknown) {
      const isAborted = wallController.signal.aborted;
      const diagnostic = isAborted
        ? `Phase aborted: wall-time cap exceeded (${this.config.wallTimeMs / 60000}min)`
        : (err instanceof Error ? err.message : String(err));

      logger.error({ runId: state.runId, phaseIndex, err }, "Phase failed");

      state = await transitionPhase(this.stateManager, state, phaseIndex, "failed", {
        completedAt: new Date().toISOString(),
        error: diagnostic,
      });

      if (err instanceof PhaseAbortedError) {
        throw err;
      }

      throw new RunHaltError(diagnostic, phaseIndex, state);
    } finally {
      clearTimeout(timer);
    }
  }
}
