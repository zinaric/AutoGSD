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
    { projectPath: z.string().describe("Absolute path to the project root") },
    async ({ projectPath }) => {
      try {
        const roadmap = await artifactReader.readRoadmap(projectPath);
        const phases = roadmap.phases.map((p) => ({
          number: p.number,
          name: p.name,
        }));
        const state = await stateManager.createRun(projectPath, phases);
        const { runId } = state;

        const orchestrator = new RunOrchestrator(stateManager);
        void orchestrator.run(runId).catch((err) => {
          logger.error({ runId, err }, "Run failed");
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
