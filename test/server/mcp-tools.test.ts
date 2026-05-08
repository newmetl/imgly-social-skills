import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTools, callTool } from "../../src/server/mcp-tools";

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
