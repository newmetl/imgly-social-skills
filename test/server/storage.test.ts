import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paths, atomicWriteFile, ensureDirs } from "../../src/server/storage";

describe("storage paths", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "cesdk-mcp-test-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("derives the data dir from a custom home", () => {
    const p = paths(home);
    expect(p.dataDir).toBe(join(home, ".cesdk-mcp"));
    expect(p.config).toBe(join(home, ".cesdk-mcp", "config.json"));
    expect(p.templatesDir).toBe(join(home, ".cesdk-mcp", "templates"));
    expect(p.rendersDir).toBe(join(home, ".cesdk-mcp", "renders"));
    expect(p.baseTemplate).toBe(join(home, ".cesdk-mcp", "base-template.scene"));
  });

  it("ensureDirs creates all required directories idempotently", async () => {
    const p = paths(home);
    await ensureDirs(p);
    await ensureDirs(p); // second call must not throw
    const stat = await import("node:fs/promises").then((m) => m.stat);
    expect((await stat(p.templatesDir)).isDirectory()).toBe(true);
    expect((await stat(p.rendersDir)).isDirectory()).toBe(true);
  });

  it("atomicWriteFile writes via tmp + rename", async () => {
    const p = paths(home);
    await ensureDirs(p);
    const target = join(p.dataDir, "demo.txt");
    await atomicWriteFile(target, "hello", { mode: 0o600 });
    expect(await readFile(target, "utf8")).toBe("hello");
  });
});
