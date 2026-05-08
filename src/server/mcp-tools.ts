import { startWizard } from "../wizard/server";
import { loadConfig } from "./config";

export type ToolContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

export type ToolResult = { content: ToolContent[] };

export type ToolDef = {
  name: string;
  description: string;
  inputSchema: object;
  handler: (input: Record<string, unknown>, ctx: ToolCtx) => Promise<ToolResult>;
};

export type ToolCtx = { home?: string };

const tools: ToolDef[] = [
  {
    name: "cesdk_open_settings",
    description: "Öffnet den Setup-Wizard für die Re-Konfiguration des Lizenz-Keys.",
    inputSchema: { type: "object", properties: {} },
    handler: async (_input, ctx) => {
      const cfg = await loadConfig(ctx.home).catch(() => null);
      const port = cfg?.wizardPort ?? 51937;
      const { url } = await startWizard({ home: ctx.home, port });
      return {
        content: [
          { type: "text", text: `Wizard läuft unter ${url}/setup. Öffne den Link im Browser.` },
        ],
      };
    },
  },
];

export async function listTools(_ctx: ToolCtx) {
  return tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

export async function callTool(args: { name: string; input: Record<string, unknown>; home?: string }): Promise<ToolResult> {
  const t = tools.find((t) => t.name === args.name);
  if (!t) {
    return { content: [{ type: "text", text: `Unbekanntes Tool: ${args.name}` }] };
  }
  return t.handler(args.input, { home: args.home });
}

export function getToolDefs(): ToolDef[] {
  return tools;
}
