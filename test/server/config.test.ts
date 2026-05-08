import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig, ConfigError } from "../../src/server/config";

describe("loadConfig", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "cfg-"));
    await mkdir(join(home, ".cesdk-mcp"), { recursive: true });
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("loads a valid config", async () => {
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
    const cfg = await loadConfig(home);
    expect(cfg.licenseKey).toBe("k");
    expect(cfg.httpPort).toBe(51938);
  });

  it("throws ConfigError when missing", async () => {
    await expect(loadConfig(home)).rejects.toBeInstanceOf(ConfigError);
  });

  it("throws ConfigError when licenseKey is empty", async () => {
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
    await expect(loadConfig(home)).rejects.toBeInstanceOf(ConfigError);
  });

  it("supplies default ports when omitted", async () => {
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "k", version: "1" }),
    );
    const cfg = await loadConfig(home);
    expect(cfg.httpPort).toBe(51938);
    expect(cfg.wizardPort).toBe(51937);
  });
});
