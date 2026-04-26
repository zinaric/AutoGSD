import { PhaseExecutor } from "./phase-executor.js";
import type { SafetyConfig } from "./phase-executor.js";
import { RunHaltError, PhaseAbortedError } from "./errors.js";
import type { StateManager } from "../state/manager.js";
import type { RunState } from "../state/types.js";
import { logger } from "../lib/logger.js";

export class RunOrchestrator {
  private readonly stateManager: StateManager;
  private readonly executor: PhaseExecutor;

  constructor(stateManager: StateManager, config?: Partial<SafetyConfig>) {
    this.stateManager = stateManager;
    this.executor = new PhaseExecutor(stateManager, config);
  }

  async run(runId: string): Promise<RunState> {
    let state = await this.stateManager.readState(runId);
    logger.info({ runId, totalPhases: state.phases.length }, "Run started");

    while (true) {
      const phaseIndex = this.stateManager.findNextIncompletePhase(state);
      if (phaseIndex === null) {
        break;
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
    }

    logger.info({ runId, deferredTests: state.deferredTests.length }, "Run completed");
    return state;
  }
}
