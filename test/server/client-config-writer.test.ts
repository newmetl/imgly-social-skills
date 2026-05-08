import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeClaudeCodeConfig } from "../../src/server/client-config-writer";

describe("writeClaudeCodeConfig", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "cccfg-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("creates the settings file with the MCP server entry", async () => {
    await writeClaudeCodeConfig({ home, command: "node", args: ["/path/server.js"] });
    const cfg = JSON.parse(await readFile(join(home, ".claude", "settings.json"), "utf8"));
    expect(cfg.mcpServers["cesdk-mcp"]).toEqual({
      command: "node",
      args: ["/path/server.js"],
    });
  });

  it("preserves other top-level keys when settings already exists", async () => {
    const existing = { theme: "dark", mcpServers: { other: { command: "x" } } };
    await writeFile(join(home, ".claude/settings.json"), JSON.stringify(existing), { flag: "wx" })
      .catch(async () => {
        const { mkdir } = await import("node:fs/promises");
        await mkdir(join(home, ".claude"), { recursive: true });
        await writeFile(join(home, ".claude/settings.json"), JSON.stringify(existing));
      });
    await writeClaudeCodeConfig({ home, command: "node", args: ["/x.js"] });
    const cfg = JSON.parse(await readFile(join(home, ".claude/settings.json"), "utf8"));
    expect(cfg.theme).toBe("dark");
    expect(cfg.mcpServers.other).toEqual({ command: "x" });
    expect(cfg.mcpServers["cesdk-mcp"].command).toBe("node");
  });
});
