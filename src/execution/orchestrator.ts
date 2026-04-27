import { PhaseExecutor } from "./phase-executor.js";
import type { SafetyConfig } from "./phase-executor.js";
import { RunHaltError, PhaseAbortedError } from "./errors.js";
import type { StateManager } from "../state/manager.js";
import type { RunState } from "../state/types.js";
import { logger } from "../lib/logger.js";
import { ReportWriter } from "../reporting/report-writer.js";
import type { RerunConfig } from "../state/schema.js";
import { DEFAULT_AUTONOMY_CONFIG } from "../autonomy/config.js";
import type { AutonomyConfig } from "../autonomy/config.js";
import path from "path";

function shouldRunPhase(
  phase: RunState["phases"][number],
  rerunConfig?: RerunConfig
): boolean {
  if (phase.status === "complete") return false;  // always skip complete
  if (!rerunConfig) return true;                  // full run: run all non-complete
  if (rerunConfig.phases) return rerunConfig.phases.includes(phase.number);
  return phase.status === "failed";               // auto-detect: only failed
}

export class RunOrchestrator {
  private readonly stateManager: StateManager;
  private readonly executor: PhaseExecutor;
  private readonly reportWriter: ReportWriter;
  private readonly autonomy: AutonomyConfig;

  constructor(stateManager: StateManager, config?: Partial<SafetyConfig>, reportWriter?: ReportWriter, autonomy?: AutonomyConfig) {
    this.stateManager = stateManager;
    this.executor = new PhaseExecutor(stateManager, config);
    this.reportWriter = reportWriter ?? new ReportWriter();
    this.autonomy = autonomy ?? DEFAULT_AUTONOMY_CONFIG;
  }

  async run(runId: string, rerunConfig?: RerunConfig): Promise<RunState> {
    let state = await this.stateManager.readState(runId);
    logger.info({ runId, totalPhases: state.phases.length, rerunConfig }, "Run started");

    // For selective re-run: compute target phase numbers before resetting state,
    // then reset targeted failed phases to pending so findNextIncompletePhase picks them up.
    // We capture targetPhaseNumbers from the original state (before reset) so skip logic
    // uses the original intent, not the post-reset statuses.
    let targetPhaseNumbers: Set<number> | undefined;
    if (rerunConfig) {
      // Determine which phases to run based on original state
      targetPhaseNumbers = new Set(
        state.phases
          .filter(p => shouldRunPhase(p, rerunConfig))
          .map(p => p.number)
      );

      state = {
        ...state,
        updatedAt: new Date().toISOString(),
        phases: state.phases.map(p => {
          if (targetPhaseNumbers!.has(p.number) && p.status === "failed") {
            return { ...p, status: "pending" as const, error: undefined, completedAt: undefined, startedAt: undefined };
          }
          return p;
        }),
      };
      await this.stateManager.writeState(state);
    }

    while (true) {
      const phaseIndex = this.stateManager.findNextIncompletePhase(state);
      if (phaseIndex === null) {
        break;
      }

      // Skip phases not in the re-run target set (for selective re-run)
      // Mark as complete in local memory to advance findNextIncompletePhase past it
      if (targetPhaseNumbers && !targetPhaseNumbers.has(state.phases[phaseIndex]!.number)) {
        state = {
          ...state,
          phases: state.phases.map((p, i) =>
            i === phaseIndex ? { ...p, status: "complete" as const } : p
          ),
        };
        continue;
      }

      logger.info({ runId, phaseIndex, phaseName: state.phases[phaseIndex]!.name }, "Executing phase");

      try {
        state = await this.executor.run(phaseIndex, state);
      } catch (err: unknown) {
        if (err instanceof RunHaltError) {
          logger.error({ runId, phaseIndex: err.phaseIndex, err }, "Run halted: non-recoverable error");
          throw err;
        }
        if (err instanceof PhaseAbortedError) {
          logger.error({ runId, phaseIndex, err }, "Phase aborted by safety cap");
          throw err;
        }
        throw err;
      }

      // Gated/manual mode: pause after each phase and return to caller for re-invocation
      if (this.autonomy.mode === "gated" || this.autonomy.mode === "manual") {
        const phase = state.phases[phaseIndex];
        logger.info({ runId, phaseIndex, phaseName: phase?.name, mode: this.autonomy.mode }, "Gated pause after phase");
        await this.stateManager.writeState(state);
        return { ...state, gatePaused: true };
      }
    }

    // Generate final report
    const runDir = path.join(".autogsd", "runs", runId);
    await this.reportWriter.generate(runId, state, runDir);

    logger.info({ runId, deferredTests: state.deferredTests.length }, "Run completed");
    return state;
  }
}
