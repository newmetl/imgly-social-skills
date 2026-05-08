import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { writeOpenClawConfig } from "../../src/server/client-config-writer";

const hasOpenclaw = spawnSync("which", ["openclaw"]).status === 0;
const itIfOpenclaw = hasOpenclaw ? it : it.skip;

describe("writeOpenClawConfig", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "ocfg-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfOpenclaw("registers cesdk-mcp via openclaw mcp set", async () => {
    await writeOpenClawConfig({ home, command: "node", args: ["/path/server.js"] });
    const file = join(home, ".openclaw/openclaw.json");
    expect(existsSync(file)).toBe(true);
    const cfg = JSON.parse(await readFile(file, "utf8"));
    expect(JSON.stringify(cfg)).toContain("cesdk-mcp");
    expect(JSON.stringify(cfg)).toContain("/path/server.js");
  });
});
