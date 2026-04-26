import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { logger } from "./lib/logger.js";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "autogsd",
    version: "0.1.0",
  });

  logger.info("AutoGSD MCP server created");
  return server;
}
