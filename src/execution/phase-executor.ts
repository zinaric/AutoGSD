import { query } from "@anthropic-ai/claude-agent-sdk";
import type { SDKResultSuccess } from "@anthropic-ai/claude-agent-sdk";
import type { StateManager } from "../state/manager.js";
import type { RunState, PhaseStatus } from "../state/types.js";
import { PhaseSummarySchema, PHASE_SUMMARY_JSON_SCHEMA } from "./summary-schema.js";
import { ConsecutiveCallGuard } from "./circuit-breaker.js";
import { PhaseAbortedError, RunHaltError } from "./errors.js";
import { logger } from "../lib/logger.js";

export interface SafetyConfig {
  wallTimeMs: number;   // default: 30 * 60 * 1000 (30 min)
  maxContinues: number; // default: 5
  maxTurns: number;     // default: 50
}

export const DEFAULT_SAFETY_CONFIG: SafetyConfig = {
  wallTimeMs: 30 * 60 * 1000,
  maxContinues: 5,
  maxTurns: 50,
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

    const prompt = buildScopedPrompt(phase, state.projectPath);

    // SAFE-02/SAFE-04: Check circuit breaker before dispatch
    this.guard.check(prompt);

    // Transition PENDING -> RUNNING
    state = await transitionPhase(this.stateManager, state, phaseIndex, "running", {
      startedAt: new Date().toISOString(),
    });
    logger.info({ runId: state.runId, phaseIndex }, "Phase transition: PENDING -> RUNNING");

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error("wall-time cap exceeded")),
      this.config.wallTimeMs
    );

    try {
      let resultMessage: SDKResultSuccess | undefined;

      for await (const message of query({
        prompt,
        options: {
          abortController: controller,
          outputFormat: { type: "json_schema", schema: PHASE_SUMMARY_JSON_SCHEMA },
          maxTurns: this.config.maxTurns,
        },
      })) {
        if (message.type === "result" && message.subtype === "success") {
          resultMessage = message as SDKResultSuccess;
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
      const isAborted = controller.signal.aborted;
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
