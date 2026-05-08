import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { copyBaseTemplateIfMissing, paths } from "./storage";
import { callTool, listTools } from "./mcp-tools";

async function main() {
  const p = paths();
  await copyBaseTemplateIfMissing(p);

  const server = new Server(
    { name: "cesdk-mcp", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: await listTools({}),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    return callTool({
      name: req.params.name,
      input: (req.params.arguments ?? {}) as Record<string, unknown>,
    });
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[cesdk-mcp] fatal:", err);
  process.exit(1);
});
