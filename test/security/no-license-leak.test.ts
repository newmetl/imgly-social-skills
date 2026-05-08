import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, copyFile, writeFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTools, callTool } from "../../src/server/mcp-tools";

const SECRET = "lic-SECRET-TOKEN-DO-NOT-LEAK";

describe("license never leaks through tool outputs", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "sec-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: SECRET, version: "1", httpPort: 51938, wizardPort: 51937 }),
      { mode: 0o600 },
    );
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("config.json is 0600", async () => {
    const s = await stat(join(home, ".cesdk-mcp/config.json"));
    expect(s.mode & 0o777).toBe(0o600);
  });

  it("listTools output never contains the license", async () => {
    const t = await listTools({ home });
    expect(JSON.stringify(t)).not.toContain(SECRET);
  });

  for (const tool of [
    "cesdk_open_settings",
    "cesdk_list_templates",
    "cesdk_create_template",
    "cesdk_get_template",
    "cesdk_delete_template",
    "cesdk_generate_image",
  ]) {
    it(`${tool} output never contains the license`, async () => {
      const r = await callTool({ home, name: tool, input: minimalInputFor(tool) }).catch((e) => ({
        content: [{ type: "text" as const, text: (e as Error).message }],
      }));
      expect(JSON.stringify(r)).not.toContain(SECRET);
    });
  }
});

function minimalInputFor(tool: string): Record<string, unknown> {
  switch (tool) {
    case "cesdk_get_template":
    case "cesdk_delete_template":
      return { id: "tpl_does_not_exist" };
    case "cesdk_create_template":
      return { name: "Sec" };
    case "cesdk_generate_image":
      return { templateId: "tpl_does_not_exist", text_values: {}, image_prompts: {} };
    default:
      return {};
  }
}
