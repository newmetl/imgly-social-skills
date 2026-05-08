import { chmod, copyFile, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nanoid } from "nanoid";

const HERE = dirname(fileURLToPath(import.meta.url));

export type Paths = {
  home: string;
  dataDir: string;
  config: string;
  templatesDir: string;
  rendersDir: string;
  baseTemplate: string;
};

export function paths(home: string = homedir()): Paths {
  const dataDir = join(home, ".cesdk-mcp");
  return {
    home,
    dataDir,
    config: join(dataDir, "config.json"),
    templatesDir: join(dataDir, "templates"),
    rendersDir: join(dataDir, "renders"),
    baseTemplate: join(dataDir, "base-template.scene"),
  };
}

export async function ensureDirs(p: Paths): Promise<void> {
  for (const d of [p.dataDir, p.templatesDir, p.rendersDir]) {
    await mkdir(d, { recursive: true });
  }
}

export async function atomicWriteFile(
  target: string,
  contents: string | Uint8Array,
  opts: { mode?: number } = {},
): Promise<void> {
  await mkdir(dirname(target), { recursive: true });
  const tmp = `${target}.tmp.${process.pid}.${nanoid(8)}`;
  await writeFile(tmp, contents);
  try {
    if (opts.mode != null) await chmod(tmp, opts.mode);
    await rename(tmp, target);
  } catch (err) {
    await unlink(tmp).catch(() => {});
    throw err;
  }
}

export async function copyBaseTemplateIfMissing(p: Paths): Promise<void> {
  await ensureDirs(p);
  if (existsSync(p.baseTemplate)) return;
  // Walk up from dist/server/ (or src/server/) to package root, then into assets/
  const candidates = [
    join(HERE, "..", "..", "assets", "base-template.scene"),
    join(HERE, "..", "..", "..", "assets", "base-template.scene"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) {
      await copyFile(c, p.baseTemplate);
      return;
    }
  }
  throw new Error("base-template.scene asset not found in package");
}
