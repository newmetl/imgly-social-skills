import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, copyFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHttpServer } from "../../src/server/http-server";

const license = process.env.CESDK_TEST_LICENSE;

describe("http server", () => {
  let home: string;
  let url: string;
  let stop: () => Promise<void>;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "http-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: license ?? "k", version: "1", httpPort: 0, wizardPort: 51937 }),
    );

    const handle = await startHttpServer({ home, port: 0 });
    url = handle.url;
    stop = handle.stop;
  });
  afterEach(async () => {
    await stop();
    await rm(home, { recursive: true, force: true });
  });

  it("rejects unknown path", async () => {
    const r = await fetch(`${url}/nope`);
    expect(r.status).toBe(404);
  });

  it("serves /api/templates as JSON (empty list initially)", async () => {
    const r = await fetch(`${url}/api/templates`);
    expect(r.status).toBe(200);
    const list = await r.json();
    expect(Array.isArray(list)).toBe(true);
  });

  it("/edit/{id} returns HTML with inlined license + template id", async () => {
    // Place a fake template scene file. /edit only reads filesystem + cfg, no engine init.
    await writeFile(join(home, ".cesdk-mcp/templates/tpl_xxxxxx.scene"), "{}");
    const r = await fetch(`${url}/edit/tpl_xxxxxx`);
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('window.__CESDK_LICENSE__ = "');
    expect(html).toContain("tpl_xxxxxx");
    expect(html).toContain("/static/editor/main.js");
  });

  it("GET/POST /scene/{id} round-trips JSON", async () => {
    await writeFile(join(home, ".cesdk-mcp/templates/tpl_yyyy22.scene"), JSON.stringify({ a: 1 }));
    const post = await fetch(`${url}/scene/tpl_yyyy22`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: 2 }),
    });
    expect(post.status).toBe(200);

    const get = await fetch(`${url}/scene/tpl_yyyy22`);
    expect(get.status).toBe(200);
    const body = await get.json();
    expect(body).toEqual({ a: 2 });
  });
});
