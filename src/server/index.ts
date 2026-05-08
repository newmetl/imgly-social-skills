import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { copyBaseTemplateIfMissing, paths } from "./storage.js";
import { callTool, listTools } from "./mcp-tools.js";
import { startHttpServer } from "./http-server.js";
import { loadConfig } from "./config.js";

async function main() {
  const p = paths();
  await copyBaseTemplateIfMissing(p);

  // Try to start the HTTP side. If the license is missing or the port is taken,
  // the MCP stdio server still starts but HTTP-backed tools (e.g. /edit) surface
  // their own errors. stderr is used for logging — stdout is the MCP protocol.
  try {
    const cfg = await loadConfig();
    const handle = await startHttpServer({ port: cfg.httpPort });
    process.stderr.write(`[cesdk-mcp] HTTP listening on ${handle.url}\n`);
  } catch (err) {
    process.stderr.write(`[cesdk-mcp] HTTP not started: ${(err as Error).message}\n`);
  }

  const server = new Server(
    { name: "cesdk-mcp", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: await listTools({}),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (req) =>
    callTool({
      name: req.params.name,
      input: (req.params.arguments ?? {}) as Record<string, unknown>,
    }),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`[cesdk-mcp] fatal: ${err}\n`);
  process.exit(1);
});
