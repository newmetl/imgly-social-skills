import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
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

export async function writeOpenClawConfig(cfg: ClientConfig): Promise<void> {
  const value = JSON.stringify({ command: cfg.command, args: cfg.args });
  await new Promise<void>((resolve, reject) => {
    const p = spawn("openclaw", ["mcp", "set", "cesdk-mcp", value], {
      stdio: "inherit",
      env: { ...process.env, HOME: cfg.home },
    });
    p.on("error", reject);
    p.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`openclaw mcp set exited with code ${code}`)),
    );
  });
}
