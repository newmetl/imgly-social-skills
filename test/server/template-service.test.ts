import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTemplate, getTemplate, listTemplates } from "../../src/server/template-service";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("template service", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "ts-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("creates a template by copying base, returns id, name, variables, editUrl", async () => {
    const t = await createTemplate({ home, name: "Standard-Post", licenseKey: license!, httpPort: 51938 });
    expect(t.id).toMatch(/^tpl_/);
    expect(t.name).toBe("Standard-Post");
    expect(t.editUrl).toBe(`http://localhost:51938/edit/${t.id}`);
    expect(Array.isArray(t.variables)).toBe(true);

    const fileContent = await readFile(join(home, ".cesdk-mcp/templates", `${t.id}.scene`), "utf8");
    expect(fileContent.length).toBeGreaterThan(0);
  });

  itIfLicensed("listTemplates returns all created templates", async () => {
    await createTemplate({ home, licenseKey: license!, httpPort: 51938 });
    await createTemplate({ home, licenseKey: license!, httpPort: 51938 });
    const list = await listTemplates({ home, httpPort: 51938 });
    expect(list).toHaveLength(2);
  });

  itIfLicensed("getTemplate returns details for a known id", async () => {
    const t = await createTemplate({ home, name: "X", licenseKey: license!, httpPort: 51938 });
    const got = await getTemplate({ home, id: t.id, httpPort: 51938, licenseKey: license! });
    expect(got?.id).toBe(t.id);
    expect(got?.name).toBe("X");
  });

  itIfLicensed("getTemplate returns null for unknown id", async () => {
    const got = await getTemplate({ home, id: "tpl_nopex9", httpPort: 51938 });
    expect(got).toBeNull();
  });
});
