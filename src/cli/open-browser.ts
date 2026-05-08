import { existsSync } from "node:fs";
import { spawn } from "node:child_process";

export type OpenBrowserResult = {
  attempted: boolean;
  method: "open" | "xdg-open" | "start" | "skipped";
};

export type OpenBrowserDeps = {
  platform: NodeJS.Platform;
  hasDisplay: boolean;
  isDockerContainer: boolean;
  spawnDetached: (command: string, args: string[]) => void;
};

const defaultSpawnDetached: OpenBrowserDeps["spawnDetached"] = (cmd, args) => {
  const child = spawn(cmd, args, { stdio: "ignore", detached: true });
  child.unref();
};

export function openBrowserBestEffort(
  url: string,
  overrides: Partial<OpenBrowserDeps> = {},
): OpenBrowserResult {
  const deps: OpenBrowserDeps = {
    platform: overrides.platform ?? process.platform,
    hasDisplay: overrides.hasDisplay ?? Boolean(process.env.DISPLAY),
    isDockerContainer:
      overrides.isDockerContainer ?? existsSync("/.dockerenv"),
    spawnDetached: overrides.spawnDetached ?? defaultSpawnDetached,
  };

  try {
    if (deps.platform === "darwin") {
      deps.spawnDetached("open", [url]);
      return { attempted: true, method: "open" };
    }

    if (deps.platform === "win32") {
      deps.spawnDetached("cmd", ["/c", "start", "", url]);
      return { attempted: true, method: "start" };
    }

    if (
      deps.platform === "linux" &&
      deps.hasDisplay &&
      !deps.isDockerContainer
    ) {
      deps.spawnDetached("xdg-open", [url]);
      return { attempted: true, method: "xdg-open" };
    }
  } catch {
    return { attempted: false, method: "skipped" };
  }

  return { attempted: false, method: "skipped" };
}
