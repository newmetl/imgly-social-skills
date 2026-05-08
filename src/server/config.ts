import { readFile } from "node:fs/promises";
import { paths } from "./storage.js";
import type { Config } from "../shared/types.js";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const DEFAULTS = { httpPort: 51938, wizardPort: 51937 };

export async function loadConfig(home?: string): Promise<Config> {
  const p = paths(home);
  let raw: string;
  try {
    raw = await readFile(p.config, "utf8");
  } catch {
    throw new ConfigError(`config.json fehlt unter ${p.config} — bitte Wizard ausführen.`);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ConfigError(`config.json ist nicht parsbar (${p.config}).`);
  }

  const licenseKey = String(parsed.licenseKey ?? "").trim();
  if (!licenseKey) {
    throw new ConfigError("licenseKey fehlt — bitte Wizard erneut ausführen.");
  }

  return {
    licenseKey,
    version: "1",
    httpPort: Number(parsed.httpPort ?? DEFAULTS.httpPort),
    wizardPort: Number(parsed.wizardPort ?? DEFAULTS.wizardPort),
  };
}
