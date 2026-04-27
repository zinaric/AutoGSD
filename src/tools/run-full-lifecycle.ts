import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StateManager } from "../state/manager.js";
import type { ArtifactReader } from "../artifacts/reader.js";
import { RunOrchestrator } from "../execution/orchestrator.js";
import { logger } from "../lib/logger.js";

export function registerRunFullLifecycle(
  server: McpServer,
  stateManager: StateManager,
  artifactReader: ArtifactReader
): void {
  server.tool(
    "autogsd-run-full-lifecycle",
    "Start a full AutoGSD run for a project. Reads ROADMAP.md to discover all phases, creates run state, fires off orchestration in the background, and returns a runId immediately. Poll autogsd-get-run-status to track progress.",
    {
      projectPath: z.string().describe("Absolute path to the project root"),
      autonomyMode: z.enum(["full", "gated", "manual"]).optional().describe("Autonomy mode: full (default), gated (pause after each phase), manual"),
    },
    async ({ projectPath, autonomyMode }) => {
      try {
        const roadmap = await artifactReader.readRoadmap(projectPath);
        const phases = roadmap.phases.map((p) => ({
          number: p.number,
          name: p.name,
        }));
        const state = await stateManager.createRun(projectPath, phases);
        const { runId } = state;

        const autonomy = autonomyMode ? { mode: autonomyMode } : undefined;
        const orchestrator = new RunOrchestrator(stateManager, undefined, undefined, autonomy);
        void orchestrator.run(runId).catch(async (err) => {
          logger.error({ runId, err }, "Run failed");
          try {
            const failedState = await stateManager.readState(runId);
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

        logger.info({ runId, phaseCount: phases.length }, "Full lifecycle started");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ runId, phases: phases.length }) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ err }, "Failed to start full lifecycle run");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
          isError: true,
        };
      }
    }
  );
}
