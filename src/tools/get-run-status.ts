import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StateManager } from "../state/manager.js";
import type { ArtifactReader } from "../artifacts/reader.js";
import { logger } from "../lib/logger.js";

export function registerGetRunStatus(
  server: McpServer,
  stateManager: StateManager,
  _artifactReader: ArtifactReader
): void {
  server.tool(
    "autogsd-get-run-status",
    "Get the current status of an AutoGSD run by runId.",
    { runId: z.string().describe("The run ID returned by autogsd-run-full-lifecycle or autogsd-run-phase") },
    async ({ runId }) => {
      try {
        const state = await stateManager.readState(runId);

        const completedPhases = state.phases
          .filter((p) => p.status === "complete")
          .map((p) => ({ number: p.number, name: p.name }));

        const currentPhase = state.phases.find(
          (p) => p.status === "running" || p.status === "pending"
        ) ?? null;

        let status: "running" | "complete" | "failed" | "pending";
        if (state.phases.some((p) => p.status === "running")) {
          status = "running";
        } else if (state.phases.every((p) => p.status === "complete")) {
          status = "complete";
        } else if (state.phases.some((p) => p.status === "failed") && !state.phases.some((p) => p.status === "running")) {
          status = "failed";
        } else {
          status = "pending";
        }

        const response = {
          runId: state.runId,
          status,
          currentPhase: currentPhase ? { number: currentPhase.number, name: currentPhase.name } : null,
          completedPhases,
          deferredTests: state.deferredTests,
        };

        logger.info({ runId, status }, "Run status queried");
        return {
          content: [{ type: "text" as const, text: JSON.stringify(response) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ err, runId }, "Failed to get run status");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
          isError: true,
        };
      }
    }
  );
}
