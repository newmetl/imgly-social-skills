import { startWizard } from "../wizard/server.js";
import { loadConfig } from "./config.js";
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
} from "./template-service.js";
import { renderImage } from "./render-service.js";
import type { Variable } from "../shared/types.js";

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
    name: "cesdk_create_template",
    description:
      "Creates a new template as a copy of the base template. Optional: name. Returns id, variables, edit URL.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "Display name of the template" } },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const t = await createTemplate({
        home: ctx.home,
        httpPort: cfg.httpPort,
        licenseKey: cfg.licenseKey,
        name: typeof input.name === "string" ? input.name : undefined,
      });
      return {
        content: [
          {
            type: "text",
            text:
              `✓ Template created\n` +
              `id: ${t.id}\n` +
              `name: ${t.name}\n` +
              `variables: ${formatVars(t.variables)}\n` +
              `editUrl: ${t.editUrl}`,
          },
        ],
      };
    },
  },
  {
    name: "cesdk_list_templates",
    description: "Lists all existing templates.",
    inputSchema: { type: "object", properties: {} },
    handler: async (_input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const list = await listTemplates({
        home: ctx.home,
        httpPort: cfg.httpPort,
        licenseKey: cfg.licenseKey,
      });
      if (list.length === 0) {
        return {
          content: [
            { type: "text", text: "No templates found. Call cesdk_create_template?" },
          ],
        };
      }
      const rows = list.map(
        (t) => `- ${t.id} · ${t.name} · vars=[${formatVars(t.variables)}] · ${t.editUrl}`,
      );
      return { content: [{ type: "text", text: rows.join("\n") }] };
    },
  },
  {
    name: "cesdk_get_template",
    description: "Returns details for a template by id.",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const id = String(input.id);
      const t = await getTemplate({
        home: ctx.home,
        id,
        httpPort: cfg.httpPort,
        licenseKey: cfg.licenseKey,
      });
      if (!t) {
        return { content: [{ type: "text", text: `Template ${id} not found.` }] };
      }
      return {
        content: [
          {
            type: "text",
            text: `id: ${t.id}\nname: ${t.name}\nvariables: ${formatVars(t.variables)}\neditUrl: ${t.editUrl}`,
          },
        ],
      };
    },
  },
  {
    name: "cesdk_delete_template",
    description: "Deletes a template by id (renders are retained).",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const id = String(input.id);
      const ok = await deleteTemplate({ home: ctx.home, id, httpPort: cfg.httpPort });
      return {
        content: [{ type: "text", text: ok ? `✓ ${id} deleted.` : `✗ ${id} not found.` }],
      };
    },
  },
  {
    name: "cesdk_generate_image",
    description:
      "Fills a template with text values and image prompts and renders the result as PNG. " +
      "text_values and image_prompts together must cover exactly the variables defined in the template.",
    inputSchema: {
      type: "object",
      required: ["templateId", "text_values", "image_prompts"],
      properties: {
        templateId: { type: "string" },
        text_values: { type: "object", additionalProperties: { type: "string" } },
        image_prompts: { type: "object", additionalProperties: { type: "string" } },
      },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      try {
        const result = await renderImage({
          home: ctx.home,
          templateId: String(input.templateId),
          text_values: (input.text_values as Record<string, string>) ?? {},
          image_prompts: (input.image_prompts as Record<string, string>) ?? {},
          licenseKey: cfg.licenseKey,
        });
        const base64 = Buffer.from(result.bytes).toString("base64");
        return {
          content: [
            { type: "image", data: base64, mimeType: "image/png" },
            {
              type: "text",
              text:
                `✓ Rendered\n` +
                `File: ${result.fileName}\n` +
                `URL: http://localhost:${cfg.httpPort}/asset/${result.fileName}\n` +
                `Local: ${result.filePath}`,
            },
          ],
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
        };
      }
    },
  },
  {
    name: "cesdk_open_settings",
    description: "Opens the setup wizard to reconfigure the license key.",
    inputSchema: { type: "object", properties: {} },
    handler: async (_input, ctx) => {
      const cfg = await loadConfig(ctx.home).catch(() => null);
      const port = cfg?.wizardPort ?? 51937;
      const { url } = await startWizard({ home: ctx.home, port });
      return {
        content: [
          { type: "text", text: `Wizard is running at ${url}/setup. Open the link in your browser.` },
        ],
      };
    },
  },
];

function formatVars(vs: Variable[]): string {
  return vs.map((v) => `${v.name}:${v.type}`).join(", ");
}

export async function listTools(_ctx: ToolCtx) {
  return tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

export async function callTool(args: {
  name: string;
  input: Record<string, unknown>;
  home?: string;
}): Promise<ToolResult> {
  const t = tools.find((t) => t.name === args.name);
  if (!t) {
    return { content: [{ type: "text", text: `Unbekanntes Tool: ${args.name}` }] };
  }
  return t.handler(args.input, { home: args.home });
}

export function getToolDefs(): ToolDef[] {
  return tools;
}
