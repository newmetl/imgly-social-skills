import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInstall } from "../../src/cli/install";

describe("runInstall", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "ins-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("prints the wizard URL, registers the client config after wizard finishes", async () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);

    const installPromise = runInstall({
      client: "claude-code",
      home,
      log,
      port: 0,
      serverCommand: "node",
      serverArgs: ["/abs/path/to/cesdk-mcp-server"],
    });

    const url = await new Promise<string>((resolve) => {
      const t = setInterval(() => {
        const m = logs.find((l) => l.includes("http://localhost:"));
        if (m) {
          clearInterval(t);
          resolve(m.match(/http:\/\/localhost:\d+/)![0]);
        }
      }, 25);
    });

    const res = await fetch(`${url}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: "lic-xyz" }),
    });
    expect(res.ok).toBe(true);

    await installPromise;

    const settings = JSON.parse(
      await readFile(join(home, ".claude/settings.json"), "utf8"),
    );
    expect(settings.mcpServers["cesdk-mcp"].args).toContain(
      "/abs/path/to/cesdk-mcp-server",
    );

    const cfg = JSON.parse(
      await readFile(join(home, ".cesdk-mcp/config.json"), "utf8"),
    );
    expect(cfg.licenseKey).toBe("lic-xyz");
  });
});
