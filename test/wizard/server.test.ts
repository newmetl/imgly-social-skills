import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paths } from "../../src/server/storage";
import { startWizard } from "../../src/wizard/server";

describe("wizard server", () => {
  let home: string;
  let url: string;
  let waitForCompletion: Promise<void>;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    home = await mkdtemp(join(tmpdir(), "wiz-"));
    const result = await startWizard({ home, port: 0 });
    url = result.url;
    waitForCompletion = result.waitForCompletion;
    stop = result.stop;
  });

  afterAll(async () => {
    await stop();
    await rm(home, { recursive: true, force: true });
  });

  it("serves the form on GET /setup", async () => {
    const res = await fetch(`${url}/setup`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("License");
    expect(body).toContain("<form");
  });

  it("writes config.json with 0600 on POST /save", async () => {
    const res = await fetch(`${url}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: "test-key-abc" }),
    });
    expect(res.status).toBe(200);
    await waitForCompletion;
    const cfgPath = paths(home).config;
    const cfg = JSON.parse(await readFile(cfgPath, "utf8"));
    expect(cfg.licenseKey).toBe("test-key-abc");
    expect(cfg.version).toBe("1");
    const s = await stat(cfgPath);
    expect(s.mode & 0o777).toBe(0o600);
  });
});
