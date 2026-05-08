import { readdir, readFile, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { newTemplateId } from "../shared/id.js";
import type { TemplateInfo, Variable } from "../shared/types.js";
import { atomicWriteFile, copyBaseTemplateIfMissing, paths } from "./storage.js";
import { withEngine } from "./engine.js";

export type TemplateOpts = { home?: string; httpPort: number; licenseKey?: string };

const META_NAME = "cesdk-mcp/name";
const META_CREATED_AT = "cesdk-mcp/createdAt";
const META_VERSION = "cesdk-mcp/version";

export async function createTemplate(
  opts: TemplateOpts & { name?: string },
): Promise<TemplateInfo> {
  if (!opts.licenseKey) throw new Error("licenseKey required for createTemplate");
  const p = paths(opts.home);
  await copyBaseTemplateIfMissing(p);

  const id = newTemplateId();
  const name = opts.name ?? `Untitled ${new Date().toISOString().slice(0, 16)}`;
  const target = join(p.templatesDir, `${id}.scene`);

  const sceneJson = await withEngine(opts.licenseKey, async (engine) => {
    await engine.scene.loadFromString(await readFile(p.baseTemplate, "utf8"));
    const page = engine.scene.getCurrentPage();
    if (page == null) throw new Error("base-template has no page");
    engine.block.setMetadata(page, META_NAME, name);
    engine.block.setMetadata(page, META_CREATED_AT, new Date().toISOString());
    engine.block.setMetadata(page, META_VERSION, "1");
    return engine.scene.saveToString();
  });

  await atomicWriteFile(target, sceneJson);

  const variables = await readVariables(target, opts.licenseKey);
  return {
    id,
    name,
    variables,
    editUrl: `http://localhost:${opts.httpPort}/edit/${id}`,
  };
}

export async function listTemplates(opts: TemplateOpts): Promise<TemplateInfo[]> {
  const p = paths(opts.home);
  if (!existsSync(p.templatesDir)) return [];
  const files = (await readdir(p.templatesDir)).filter((f) => f.endsWith(".scene"));
  if (!opts.licenseKey) {
    return files.map((f) => {
      const id = f.replace(/\.scene$/, "");
      return {
        id,
        name: id,
        variables: [],
        editUrl: `http://localhost:${opts.httpPort}/edit/${id}`,
      };
    });
  }
  return Promise.all(
    files.map(async (f) => {
      const id = f.replace(/\.scene$/, "");
      return (await getTemplate({ ...opts, id }))!;
    }),
  );
}

export async function getTemplate(
  opts: TemplateOpts & { id: string },
): Promise<TemplateInfo | null> {
  const p = paths(opts.home);
  const file = join(p.templatesDir, `${opts.id}.scene`);
  if (!existsSync(file)) return null;
  const variables = opts.licenseKey ? await readVariables(file, opts.licenseKey) : [];
  const name = opts.licenseKey ? await readName(file, opts.licenseKey) : opts.id;
  return {
    id: opts.id,
    name,
    variables,
    editUrl: `http://localhost:${opts.httpPort}/edit/${opts.id}`,
  };
}

export async function deleteTemplate(opts: TemplateOpts & { id: string }): Promise<boolean> {
  const p = paths(opts.home);
  const file = join(p.templatesDir, `${opts.id}.scene`);
  if (!existsSync(file)) return false;
  await unlink(file);
  return true;
}

export async function loadSceneText(opts: TemplateOpts & { id: string }): Promise<string | null> {
  const p = paths(opts.home);
  const file = join(p.templatesDir, `${opts.id}.scene`);
  if (!existsSync(file)) return null;
  return readFile(file, "utf8");
}

export async function saveSceneText(
  opts: TemplateOpts & { id: string; sceneJson: string },
): Promise<void> {
  const p = paths(opts.home);
  const file = join(p.templatesDir, `${opts.id}.scene`);
  await atomicWriteFile(file, opts.sceneJson);
}

async function readVariables(file: string, licenseKey: string): Promise<Variable[]> {
  return withEngine(licenseKey, async (engine) => {
    await engine.scene.loadFromString(await readFile(file, "utf8"));

    // Text variables via the CE.SDK variable system (text-only by design).
    const textNames = engine.variable.findAll();
    const text: Variable[] = textNames.map((name) => ({ name, type: "text" }));

    // Image slots = named image placeholder blocks. Convention: user marks
    // an image block as a placeholder in the editor and gives it a name; both
    // are standard CE.SDK editor functions.
    const placeholders = engine.block.findAllPlaceholders();
    const image: Variable[] = [];
    for (const blockId of placeholders) {
      const name = engine.block.getName(blockId);
      if (name.length > 0) image.push({ name, type: "image" });
    }

    return [...text, ...image];
  });
}

async function readName(file: string, licenseKey: string): Promise<string> {
  return withEngine(licenseKey, async (engine) => {
    await engine.scene.loadFromString(await readFile(file, "utf8"));
    const page = engine.scene.getCurrentPage();
    if (page == null) return "Unknown";
    const name = engine.block.getMetadata(page, META_NAME);
    return name.length > 0 ? name : "Unknown";
  });
}
