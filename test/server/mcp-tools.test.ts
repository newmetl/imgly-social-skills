import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { copyFile, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { listTools, callTool } from "../../src/server/mcp-tools";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("MCP tool registry", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "mcp-"));
    await mkdir(join(home, ".cesdk-mcp"), { recursive: true });
    // wizardPort: 0 → random port in tests; avoids conflict with real default 51937
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "k", version: "1", httpPort: 51938, wizardPort: 0 }),
    );
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("includes cesdk_open_settings", async () => {
    const tools = await listTools({ home });
    const names = tools.map((t) => t.name);
    expect(names).toContain("cesdk_open_settings");
  });

  it("cesdk_open_settings returns a wizard URL", async () => {
    const result = await callTool({ home, name: "cesdk_open_settings", input: {} });
    expect(result.content[0].type).toBe("text");
    expect((result.content[0] as { text: string }).text).toMatch(/http:\/\/localhost:\d+\/setup/);
  });
});

describe("CRUD tools", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "crud-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: license ?? "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("cesdk_create_template returns a text block with id + editUrl", async () => {
    const r = await callTool({ home, name: "cesdk_create_template", input: { name: "T1" } });
    const text = (r.content[0] as { text: string }).text;
    expect(text).toMatch(/tpl_/);
    expect(text).toMatch(/http:\/\/localhost:51938\/edit\/tpl_/);
  });

  itIfLicensed("cesdk_list_templates lists what was created", async () => {
    await callTool({ home, name: "cesdk_create_template", input: { name: "A" } });
    await callTool({ home, name: "cesdk_create_template", input: { name: "B" } });
    const r = await callTool({ home, name: "cesdk_list_templates", input: {} });
    const text = (r.content[0] as { text: string }).text;
    expect(text).toMatch(/A/);
    expect(text).toMatch(/B/);
  });

  itIfLicensed("cesdk_delete_template removes by id", async () => {
    const c = await callTool({ home, name: "cesdk_create_template", input: { name: "X" } });
    const id = (c.content[0] as { text: string }).text.match(/tpl_[a-z2-7]+/)![0];
    const r = await callTool({ home, name: "cesdk_delete_template", input: { id } });
    expect((r.content[0] as { text: string }).text).toMatch(/gelöscht/);
  });
});

const mswForGen = setupServer(
  http.get("https://image.pollinations.ai/prompt/:rest*", () =>
    HttpResponse.arrayBuffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, {
      headers: { "Content-Type": "image/png" },
    }),
  ),
);

describe("cesdk_generate_image", () => {
  let home: string;
  beforeEach(async () => {
    mswForGen.listen({ onUnhandledRequest: "bypass" });
    home = await mkdtemp(join(tmpdir(), "gen-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: license ?? "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
  });
  afterEach(async () => {
    mswForGen.close();
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("returns image-content + text-content for a valid call", async () => {
    const c = await callTool({ home, name: "cesdk_create_template", input: { name: "G" } });
    const id = (c.content[0] as { text: string }).text.match(/tpl_[a-z2-7]+/)![0];

    const r = await callTool({
      home,
      name: "cesdk_generate_image",
      input: {
        templateId: id,
        text_values: {},
        image_prompts: {},
      },
    });
    const types = r.content.map((c) => c.type);
    expect(types).toContain("text");
  });
});
