import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StateManager } from "../state/manager.js";
import type { ArtifactReader } from "../artifacts/reader.js";
import { RunOrchestrator } from "../execution/orchestrator.js";
import { logger } from "../lib/logger.js";

export function registerRunPhase(
  server: McpServer,
  stateManager: StateManager,
  artifactReader: ArtifactReader
): void {
  server.tool(
    "autogsd-run-phase",
    "Execute a single phase of an AutoGSD run. Finds an existing run for the project or creates a new one, then fires off execution of the specified phase in the background. Returns runId immediately.",
    {
      projectPath: z.string().describe("Absolute path to the project root"),
      phase: z.number().describe("Phase number to execute"),
      rerunFailed: z.boolean().optional().describe("If true, re-run all failed phases (ignores the phase parameter)"),
    },
    async ({ projectPath, phase, rerunFailed }) => {
      try {
        // Find an existing run for this project or create a new one
        const existingRuns = await stateManager.listRuns();
        let runId: string | undefined;

        for (const id of existingRuns) {
          try {
            const s = await stateManager.readState(id);
            if (s.projectPath === projectPath) {
              runId = id;
              break;
            }
          } catch {
            logger.warn({ runId: id }, "Skipping unreadable run state");
          }
        }

        if (!runId) {
          const roadmap = await artifactReader.readRoadmap(projectPath);
          const phases = roadmap.phases.map((p) => ({
            number: p.number,
            name: p.name,
          }));
          const state = await stateManager.createRun(projectPath, phases);
          runId = state.runId;
        }

        const orchestrator = new RunOrchestrator(stateManager);

        // rerunFailed: auto-detect failed phases (no phases array = re-run all failed)
        // otherwise: target specific phase number
        const rerunConfig = rerunFailed ? {} : { phases: [phase] };

        void orchestrator.run(runId, rerunConfig).catch(async (err) => {
          logger.error({ runId, phase, err }, "Phase run failed");
          try {
            const failedState = await stateManager.readState(runId!);
            const updated = {
              ...failedState,
              updatedAt: new Date().toISOString(),
              phases: failedState.phases.map(p =>
                p.status === "running" ? { ...p, status: "failed" as const, error: String(err) } : p
              ),
            };
            await stateManager.writeState(updated);
          } catch { /* state cleanup is best-effort */ }
        });

        logger.info({ runId, phase, rerunFailed }, "Phase execution started");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ runId, phase: rerunFailed ? "auto-detect-failed" : phase }) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ err }, "Failed to start phase run");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
          isError: true,
        };
      }
    }
  );
}
