import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, copyFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderImage, ValidationError } from "../../src/server/render-service";
import { createTemplate } from "../../src/server/template-service";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

// NOTE: image fetching for `image_prompts` is performed by the CE.SDK engine itself
// using its native HTTP stack, NOT via node:http/fetch — so MSW cannot intercept it.
// If/when the base template (Task 19) introduces image placeholders, the licensed
// test below requires real internet connectivity to image.pollinations.ai. As long
// as the placeholder asset has no image placeholders, image_prompts stays empty
// and no external network call happens during the test.

describe("renderImage", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "render-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("rejects unknown templateId", async () => {
    await expect(
      renderImage({
        home,
        templateId: "tpl_nope",
        text_values: {},
        image_prompts: {},
        licenseKey: license!,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  itIfLicensed("rejects when a known variable is missing", async () => {
    const t = await createTemplate({ home, licenseKey: license!, httpPort: 51938 });
    if (t.variables.length === 0) return;

    await expect(
      renderImage({
        home,
        templateId: t.id,
        text_values: {},
        image_prompts: {},
        licenseKey: license!,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  itIfLicensed("renders a PNG and writes it to renders/", async () => {
    const t = await createTemplate({ home, licenseKey: license!, httpPort: 51938 });
    const text_values: Record<string, string> = Object.fromEntries(
      t.variables.filter((v) => v.type === "text").map((v) => [v.name, "demo"]),
    );
    const image_prompts: Record<string, string> = Object.fromEntries(
      t.variables.filter((v) => v.type === "image").map((v) => [v.name, "background"]),
    );
    const result = await renderImage({
      home,
      templateId: t.id,
      text_values,
      image_prompts,
      licenseKey: license!,
    });

    expect(result.fileName).toMatch(new RegExp(`^${t.id}-\\d+\\.png$`));
    expect(result.bytes.byteLength).toBeGreaterThan(0);

    const files = await readdir(join(home, ".cesdk-mcp/renders"));
    expect(files).toContain(result.fileName);
  });
});
