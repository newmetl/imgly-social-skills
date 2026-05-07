import { chmod, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { nanoid } from "nanoid";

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
