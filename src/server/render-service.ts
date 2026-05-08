import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWriteFile, paths } from "./storage.js";
import { withEngine } from "./engine.js";
import { buildPollinationsUrl } from "./pollinations-client.js";

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
export class RenderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RenderError";
  }
}

export type RenderOptions = {
  home?: string;
  templateId: string;
  text_values: Record<string, string>;
  image_prompts: Record<string, string>;
  licenseKey: string;
};

export type RenderResult = {
  bytes: Uint8Array;
  fileName: string;
  filePath: string;
};

export async function renderImage(opts: RenderOptions): Promise<RenderResult> {
  const p = paths(opts.home);
  const sceneFile = join(p.templatesDir, `${opts.templateId}.scene`);
  const sceneJson = await readFile(sceneFile, "utf8").catch(() => null);
  if (!sceneJson) {
    throw new ValidationError(`Template ${opts.templateId} nicht gefunden.`);
  }

  return withEngine(opts.licenseKey, async (engine) => {
    await engine.scene.loadFromString(sceneJson);

    const textVarNames: string[] = engine.variable.findAll();
    const imageSlots: { name: string; blockId: number }[] = [];
    for (const blockId of engine.block.findAllPlaceholders()) {
      const name = engine.block.getName(blockId);
      if (name.length > 0) imageSlots.push({ name, blockId });
    }
    const imageSlotNames = imageSlots.map((s) => s.name);

    const textKeys = new Set(Object.keys(opts.text_values));
    const imageKeys = new Set(Object.keys(opts.image_prompts));
    const missingText = textVarNames.filter((n) => !textKeys.has(n));
    const missingImage = imageSlotNames.filter((n) => !imageKeys.has(n));
    const unknownText = [...textKeys].filter((k) => !textVarNames.includes(k));
    const unknownImage = [...imageKeys].filter((k) => !imageSlotNames.includes(k));

    if (missingText.length || missingImage.length || unknownText.length || unknownImage.length) {
      throw new ValidationError(
        `Variablen-Mismatch:\n` +
          `  text fehlend=[${missingText.join(",")}], unbekannt=[${unknownText.join(",")}], erwartet=[${textVarNames.join(",")}]\n` +
          `  image fehlend=[${missingImage.join(",")}], unbekannt=[${unknownImage.join(",")}], erwartet=[${imageSlotNames.join(",")}]`,
      );
    }

    for (const [name, value] of Object.entries(opts.text_values)) {
      engine.variable.setString(name, value);
    }

    const slotByName = new Map(imageSlots.map((s) => [s.name, s.blockId]));
    for (const [name, prompt] of Object.entries(opts.image_prompts)) {
      const blockId = slotByName.get(name)!;
      const width = Math.max(64, Math.round(engine.block.getFrameWidth(blockId)) || 1024);
      const height = Math.max(64, Math.round(engine.block.getFrameHeight(blockId)) || 1024);
      const fill = engine.block.getFill(blockId);
      engine.block.setString(
        fill,
        "fill/image/imageFileURI",
        buildPollinationsUrl({ prompt, width, height }),
      );
    }

    const page = engine.scene.getCurrentPage();
    if (page == null) throw new RenderError("Scene hat keine Page");
    const blob = await engine.block.export(page, { mimeType: "image/png" });
    const bytes = new Uint8Array(await blob.arrayBuffer());

    const fileName = `${opts.templateId}-${Date.now()}.png`;
    const filePath = join(p.rendersDir, fileName);
    await atomicWriteFile(filePath, bytes);

    return { bytes, fileName, filePath };
  });
}
