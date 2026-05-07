import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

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
  const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
  await writeFile(tmp, contents);
  if (opts.mode != null) await chmod(tmp, opts.mode);
  await rename(tmp, target);
}
