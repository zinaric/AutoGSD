import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StateManager } from "./state/manager.js";
import { ArtifactReader } from "./artifacts/reader.js";
import { logger } from "./lib/logger.js";
import { registerRunFullLifecycle } from "./tools/run-full-lifecycle.js";
import { registerRunPhase } from "./tools/run-phase.js";
import { registerGetRunStatus } from "./tools/get-run-status.js";
import { registerDryRun } from "./tools/dry-run.js";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "autogsd",
    version: "0.1.0",
  });

  const stateManager = new StateManager();
  const artifactReader = new ArtifactReader();

  registerRunFullLifecycle(server, stateManager, artifactReader);
  registerRunPhase(server, stateManager, artifactReader);
  registerGetRunStatus(server, stateManager, artifactReader);
  registerDryRun(server, stateManager, artifactReader);

  logger.info(
    "AutoGSD MCP server created with tools: autogsd-run-full-lifecycle, autogsd-run-phase, autogsd-get-run-status, autogsd-dry-run"
  );
  return server;
}
