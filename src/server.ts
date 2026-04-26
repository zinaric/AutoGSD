import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { StateManager } from "./state/manager.js";
import { ArtifactReader } from "./artifacts/reader.js";
import { logger } from "./lib/logger.js";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "autogsd",
    version: "0.1.0",
  });

  const stateManager = new StateManager();
  const artifactReader = new ArtifactReader();

  // Tool: autogsd-run — Start a new run for a project
  server.tool(
    "autogsd-run",
    "Start a new AutoGSD run for a project. Reads ROADMAP.md to discover phases, creates run state, returns run ID immediately.",
    { projectPath: z.string().describe("Absolute path to the project root") },
    async ({ projectPath }) => {
      try {
        const roadmap = await artifactReader.readRoadmap(projectPath);
        const phases = roadmap.phases.map((p) => ({
          number: p.number,
          name: p.name,
        }));
        const state = await stateManager.createRun(projectPath, phases);
        logger.info({ runId: state.runId, phaseCount: phases.length }, "Run started");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ runId: state.runId, phases: phases.length }) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ err }, "Failed to start run");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
          isError: true,
        };
      }
    }
  );

  // Tool: autogsd-status — Get status of an existing run
  server.tool(
    "autogsd-status",
    "Get the current status of an AutoGSD run.",
    { runId: z.string().describe("The run ID returned by autogsd-run") },
    async ({ runId }) => {
      try {
        const state = await stateManager.readState(runId);
        const nextPhase = stateManager.findNextIncompletePhase(state);
        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({
              runId: state.runId,
              projectPath: state.projectPath,
              createdAt: state.createdAt,
              phases: state.phases.map((p) => ({ number: p.number, name: p.name, status: p.status })),
              nextPhaseIndex: nextPhase,
              complete: nextPhase === null,
            }),
          }],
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

  logger.info("AutoGSD MCP server created with tools: autogsd-run, autogsd-status");
  return server;
}
