import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { StateManager } from "../state/manager.js";
import type { ArtifactReader } from "../artifacts/reader.js";
import { logger } from "../lib/logger.js";

export function registerDryRun(
  server: McpServer,
  _stateManager: StateManager,
  artifactReader: ArtifactReader
): void {
  server.tool(
    "autogsd-dry-run",
    "Preview what AutoGSD would execute for a project without creating run state or invoking subagents.",
    { projectPath: z.string().describe("Absolute path to the project root") },
    async ({ projectPath }) => {
      try {
        const roadmap = await artifactReader.readRoadmap(projectPath);
        const phases = roadmap.phases.map((p) => ({
          number: p.number,
          name: p.name,
          wouldExecute: true,
        }));

        const response = {
          phases,
          totalPhases: phases.length,
          note: "No state changes made",
        };

        logger.info({ projectPath, totalPhases: phases.length }, "Dry run preview generated");
        return {
          content: [{ type: "text" as const, text: JSON.stringify(response) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ err }, "Failed to generate dry run preview");
        return {
          content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
          isError: true,
        };
      }
    }
  );
}
