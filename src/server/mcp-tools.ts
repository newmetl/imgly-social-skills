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
      "Erstellt ein neues Template als Kopie des Basis-Templates. Optional: name. Gibt id, Variablen, edit-URL zurück.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "Anzeigename des Templates" } },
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
              `✓ Template erstellt\n` +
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
    description: "Listet alle vorhandenen Templates auf.",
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
            { type: "text", text: "Keine Templates vorhanden. cesdk_create_template aufrufen?" },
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
    description: "Liefert Details zu einem Template per id.",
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
        return { content: [{ type: "text", text: `Template ${id} nicht gefunden.` }] };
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
    description: "Löscht ein Template per id (Renders bleiben erhalten).",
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
        content: [{ type: "text", text: ok ? `✓ ${id} gelöscht.` : `✗ ${id} nicht gefunden.` }],
      };
    },
  },
  {
    name: "cesdk_generate_image",
    description:
      "Befüllt ein Template mit Text-Werten und Bild-Prompts und rendert das Ergebnis als PNG. " +
      "text_values und image_prompts müssen zusammen genau die im Template definierten Variablen abdecken.",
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
                `✓ Gerendert\n` +
                `Datei: ${result.fileName}\n` +
                `URL: http://localhost:${cfg.httpPort}/asset/${result.fileName}\n` +
                `Lokal: ${result.filePath}`,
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
