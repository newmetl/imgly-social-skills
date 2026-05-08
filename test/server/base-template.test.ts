import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyBaseTemplateIfMissing, paths } from "../../src/server/storage";

describe("copyBaseTemplateIfMissing", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "bt-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("copies the asset on first call", async () => {
    const p = paths(home);
    await copyBaseTemplateIfMissing(p);
    const data = await readFile(p.baseTemplate, "utf8");
    expect(data.startsWith("UBQ1")).toBe(true);
  });

  it("is idempotent — does not overwrite an existing file", async () => {
    const p = paths(home);
    await copyBaseTemplateIfMissing(p);
    const { writeFile } = await import("node:fs/promises");
    await writeFile(p.baseTemplate, "manually-edited");
    await copyBaseTemplateIfMissing(p);
    expect(await readFile(p.baseTemplate, "utf8")).toBe("manually-edited");
  });
});
