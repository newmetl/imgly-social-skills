import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

export type ClientConfig = {
  home: string;
  command: string;
  args: string[];
};

export async function writeClaudeCodeConfig(cfg: ClientConfig): Promise<void> {
  const dir = join(cfg.home, ".claude");
  const file = join(dir, "settings.json");
  await mkdir(dir, { recursive: true });

  const existing = existsSync(file)
    ? JSON.parse(await readFile(file, "utf8"))
    : {};
  const next = {
    ...existing,
    mcpServers: {
      ...(existing.mcpServers ?? {}),
      "cesdk-mcp": { command: cfg.command, args: cfg.args },
    },
  };
  await writeFile(file, JSON.stringify(next, null, 2));
}

// OpenClaw-equivalent stub. Actual file path/format must be verified
// during implementation against current OpenClaw docs (see plan §risks).
export async function writeOpenClawConfig(_cfg: ClientConfig): Promise<void> {
  throw new Error(
    "OpenClaw config write not yet implemented — verify location/format against OpenClaw docs",
  );
}
