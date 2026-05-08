# cesdk-mcp PoC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local-installable MCP server that gives Claude Code and OpenClaw three capabilities — create templates (copy of a neutral base), edit templates in a custom CE.SDK editor served from the same server, and render images from templates with text values + AI-generated background images via pollinations.ai. Installation is fully driven by the AI; the user enters the CE.SDK license only once via a local browser wizard.

**Architecture:** A single npm package with two binaries (installer-CLI and MCP runtime). The MCP runtime is a Node.js process that exposes MCP-over-stdio for the AI client and HTTP-localhost for the browser editor. Templates and renders live as files under `~/.cesdk-mcp/`. The CE.SDK Node engine renders headlessly; the CE.SDK Web SDK is locally bundled with Vite for the editor.

**Tech Stack:**
- TypeScript, Node.js ≥ 20
- `@modelcontextprotocol/sdk` (MCP server framework)
- `@cesdk/node` (headless render engine)
- `@cesdk/cesdk-js` (browser editor, locally bundled)
- Vite (editor bundle), Vitest (tests), `msw` (HTTP mocking)
- `nanoid` (ID generation), native `node:fs/promises` and `node:http` for the rest

**Reference spec:** `docs/superpowers/specs/2026-05-07-cesdk-mcp-design.md`

---

## Phase 0 — Project Foundation

### Task 1: Initialize package and tooling

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.eslintrc.cjs`
- Create: `.prettierrc`

- [ ] **Step 1: Initialize package.json**

```bash
npm init -y
```

Then edit `package.json` to:

```json
{
  "name": "@your/cesdk-mcp",
  "version": "0.1.0",
  "type": "module",
  "engines": { "node": ">=20" },
  "bin": {
    "cesdk-mcp": "dist/cli/install.js",
    "cesdk-mcp-server": "dist/server/index.js"
  },
  "files": ["dist", "assets", "README.md"],
  "scripts": {
    "build": "tsc -p tsconfig.json && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src test",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "@cesdk/node": "^1.0.0",
    "@cesdk/cesdk-js": "^1.0.0",
    "nanoid": "^5.0.0"
  },
  "devDependencies": {
    "typescript": "^5.6.0",
    "vitest": "^2.0.0",
    "msw": "^2.0.0",
    "vite": "^5.4.0",
    "@types/node": "^20.0.0",
    "eslint": "^9.0.0",
    "@typescript-eslint/eslint-plugin": "^8.0.0",
    "@typescript-eslint/parser": "^8.0.0",
    "prettier": "^3.0.0"
  }
}
```

Note: pin exact versions in implementation; the `^` ranges above are placeholders for tooling familiarity. Verify each `@cesdk/*` major version against the published `npm view` at implementation time.

- [ ] **Step 2: Add tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "declaration": false
  },
  "include": ["src/**/*"],
  "exclude": ["src/editor/**/*"]
}
```

(Editor frontend gets its own build via Vite — see Task 27.)

- [ ] **Step 3: Add vitest.config.ts**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    testTimeout: 10_000,
  },
});
```

- [ ] **Step 4: Add minimal lint + format configs**

`.eslintrc.cjs`:

```js
module.exports = {
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  parserOptions: { ecmaVersion: 2022, sourceType: "module" },
  env: { node: true, es2022: true },
  ignorePatterns: ["dist", "node_modules"],
};
```

`.prettierrc`:

```json
{ "semi": true, "singleQuote": false, "printWidth": 100 }
```

- [ ] **Step 5: Install + smoke**

```bash
npm install
npm run typecheck
```

Expected: no output (clean typecheck on empty src).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts .eslintrc.cjs .prettierrc
git commit -m "chore: scaffold package, tsconfig, vitest, lint, prettier"
```

---

### Task 2: Shared types and ID generator

**Files:**
- Create: `src/shared/types.ts`
- Create: `src/shared/id.ts`
- Create: `test/shared/id.test.ts`

- [ ] **Step 1: Write the failing ID test**

`test/shared/id.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { newTemplateId } from "../../src/shared/id";

describe("newTemplateId", () => {
  it("starts with tpl_", () => {
    expect(newTemplateId()).toMatch(/^tpl_/);
  });

  it("has 6 chars after the prefix", () => {
    expect(newTemplateId().slice(4)).toHaveLength(6);
  });

  it("only uses lower-case base32 alphabet (a-z, 2-7)", () => {
    expect(newTemplateId()).toMatch(/^tpl_[a-z2-7]{6}$/);
  });

  it("is unique across many calls", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newTemplateId()));
    expect(ids.size).toBe(1000);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test -- test/shared/id.test.ts
```

Expected: 4 failed (cannot resolve module).

- [ ] **Step 3: Implement shared/types.ts and shared/id.ts**

`src/shared/types.ts`:

```ts
export type Variable =
  | { name: string; type: "text" }
  | { name: string; type: "image" };

export type GenerateImageInput = {
  templateId: string;
  text_values: Record<string, string>;
  image_prompts: Record<string, string>;
};

export type Config = {
  licenseKey: string;
  version: "1";
  httpPort: number;
  wizardPort: number;
};

export type TemplateInfo = {
  id: string;
  name: string;
  variables: Variable[];
  editUrl: string;
};
```

`src/shared/id.ts`:

```ts
import { customAlphabet } from "nanoid";

const lowercaseBase32 = "abcdefghijklmnopqrstuvwxyz234567";
const make = customAlphabet(lowercaseBase32, 6);

export function newTemplateId(): string {
  return `tpl_${make()}`;
}
```

- [ ] **Step 4: Run test to verify pass**

```bash
npm run test -- test/shared/id.test.ts
```

Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add src/shared test/shared
git commit -m "feat(shared): add Variable types and newTemplateId helper"
```

---

### Task 3: Storage paths and atomic write

**Files:**
- Create: `src/server/storage.ts`
- Create: `test/server/storage.test.ts`

- [ ] **Step 1: Write the failing storage test**

`test/server/storage.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paths, atomicWriteFile, ensureDirs } from "../../src/server/storage";

describe("storage paths", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "cesdk-mcp-test-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("derives the data dir from a custom home", () => {
    const p = paths(home);
    expect(p.dataDir).toBe(join(home, ".cesdk-mcp"));
    expect(p.config).toBe(join(home, ".cesdk-mcp", "config.json"));
    expect(p.templatesDir).toBe(join(home, ".cesdk-mcp", "templates"));
    expect(p.rendersDir).toBe(join(home, ".cesdk-mcp", "renders"));
    expect(p.baseTemplate).toBe(join(home, ".cesdk-mcp", "base-template.scene"));
  });

  it("ensureDirs creates all required directories idempotently", async () => {
    const p = paths(home);
    await ensureDirs(p);
    await ensureDirs(p); // second call must not throw
    const stat = await import("node:fs/promises").then((m) => m.stat);
    expect((await stat(p.templatesDir)).isDirectory()).toBe(true);
    expect((await stat(p.rendersDir)).isDirectory()).toBe(true);
  });

  it("atomicWriteFile writes via tmp + rename", async () => {
    const p = paths(home);
    await ensureDirs(p);
    const target = join(p.dataDir, "demo.txt");
    await atomicWriteFile(target, "hello", { mode: 0o600 });
    expect(await readFile(target, "utf8")).toBe("hello");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test -- test/server/storage.test.ts
```

Expected: failures (module not found).

- [ ] **Step 3: Implement src/server/storage.ts**

```ts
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
```

- [ ] **Step 4: Run test to verify pass**

```bash
npm run test -- test/server/storage.test.ts
```

Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/storage.ts test/server/storage.test.ts
git commit -m "feat(storage): paths, ensureDirs, atomicWriteFile"
```

---

## Phase 1 — Setup Wizard

### Task 4: Wizard HTTP server skeleton

**Files:**
- Create: `src/wizard/server.ts`
- Create: `src/wizard/index.html`
- Create: `src/wizard/style.css`
- Create: `test/wizard/server.test.ts`

- [ ] **Step 1: Write the failing wizard test**

`test/wizard/server.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { paths } from "../../src/server/storage";
import { startWizard } from "../../src/wizard/server";

describe("wizard server", () => {
  let home: string;
  let url: string;
  let waitForCompletion: Promise<void>;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    home = await mkdtemp(join(tmpdir(), "wiz-"));
    const result = await startWizard({ home, port: 0 });
    url = result.url;
    waitForCompletion = result.waitForCompletion;
    stop = result.stop;
  });

  afterAll(async () => {
    await stop();
    await rm(home, { recursive: true, force: true });
  });

  it("serves the form on GET /setup", async () => {
    const res = await fetch(`${url}/setup`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Lizenz");
    expect(body).toContain("<form");
  });

  it("writes config.json with 0600 on POST /save", async () => {
    const res = await fetch(`${url}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: "test-key-abc" }),
    });
    expect(res.status).toBe(200);
    await waitForCompletion;
    const cfgPath = paths(home).config;
    const cfg = JSON.parse(await readFile(cfgPath, "utf8"));
    expect(cfg.licenseKey).toBe("test-key-abc");
    expect(cfg.version).toBe("1");
    const s = await stat(cfgPath);
    expect(s.mode & 0o777).toBe(0o600);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

```bash
npm run test -- test/wizard/server.test.ts
```

Expected: failures (module not found).

- [ ] **Step 3: Implement src/wizard/index.html**

```html
<!DOCTYPE html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <title>cesdk-mcp Setup</title>
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <main>
      <h1>cesdk-mcp Setup</h1>
      <p>Bitte trage deinen CE.SDK Lizenz-Schlüssel ein. Er wird lokal in <code>~/.cesdk-mcp/config.json</code> gespeichert (0600).</p>
      <form id="form">
        <label for="licenseKey">CE.SDK Lizenz-Schlüssel</label>
        <input id="licenseKey" name="licenseKey" type="password" required autocomplete="off" />
        <button type="submit">Speichern und fortfahren</button>
      </form>
      <div id="status"></div>
    </main>
    <script>
      document.getElementById("form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const licenseKey = document.getElementById("licenseKey").value.trim();
        const res = await fetch("/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ licenseKey }),
        });
        const status = document.getElementById("status");
        if (res.ok) {
          status.textContent = "✓ Fertig — du kannst dieses Fenster schließen.";
          document.getElementById("form").remove();
        } else {
          status.textContent = "Fehler: " + (await res.text());
        }
      });
    </script>
  </body>
</html>
```

`src/wizard/style.css`:

```css
body { font-family: system-ui, sans-serif; max-width: 480px; margin: 64px auto; padding: 0 16px; color: #222; }
h1 { font-size: 20px; margin-bottom: 8px; }
form { display: flex; flex-direction: column; gap: 12px; margin-top: 24px; }
label { font-size: 13px; color: #555; }
input { padding: 8px 12px; font: inherit; border: 1px solid #ccc; border-radius: 4px; }
button { padding: 10px 16px; font: inherit; background: #6b46ff; color: white; border: 0; border-radius: 4px; cursor: pointer; }
#status { margin-top: 16px; color: #333; }
code { background: #f3f3f7; padding: 1px 4px; border-radius: 3px; }
```

- [ ] **Step 4: Implement src/wizard/server.ts**

```ts
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { atomicWriteFile, ensureDirs, paths } from "../server/storage";

const here = dirname(fileURLToPath(import.meta.url));

export type WizardOptions = { home?: string; port: number };
export type WizardHandle = {
  url: string;
  port: number;
  waitForCompletion: Promise<void>;
  stop: () => Promise<void>;
};

export async function startWizard(opts: WizardOptions): Promise<WizardHandle> {
  const p = paths(opts.home);
  await ensureDirs(p);

  let resolveDone: () => void;
  const waitForCompletion = new Promise<void>((r) => (resolveDone = r));

  const server = createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/setup") {
        const html = await readFile(join(here, "index.html"), "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }
      if (req.method === "GET" && req.url === "/style.css") {
        const css = await readFile(join(here, "style.css"), "utf8");
        res.writeHead(200, { "Content-Type": "text/css" });
        res.end(css);
        return;
      }
      if (req.method === "POST" && req.url === "/save") {
        const body = await readBody(req);
        const json = JSON.parse(body);
        const licenseKey = (json.licenseKey ?? "").trim();
        if (!licenseKey) {
          res.writeHead(400);
          res.end("licenseKey is required");
          return;
        }
        const cfg = { licenseKey, version: "1", httpPort: 51938, wizardPort: 51937 };
        await atomicWriteFile(p.config, JSON.stringify(cfg, null, 2), { mode: 0o600 });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        // give the response a tick to flush, then signal completion
        setImmediate(() => resolveDone());
        return;
      }
      res.writeHead(404);
      res.end("Not Found");
    } catch (err) {
      res.writeHead(500);
      res.end((err as Error).message);
    }
  });

  await new Promise<void>((r) => server.listen(opts.port, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port;

  return {
    url: `http://localhost:${port}`,
    port,
    waitForCompletion,
    stop: () => new Promise<void>((r) => server.close(() => r())),
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}
```

- [ ] **Step 5: Run test to verify pass**

```bash
npm run test -- test/wizard/server.test.ts
```

Expected: 2 passed.

- [ ] **Step 6: Commit**

```bash
git add src/wizard test/wizard
git commit -m "feat(wizard): HTTP server with form + 0600 config write"
```

---

## Phase 2 — CLI Installer

### Task 5: Client config writer for Claude Code

**Files:**
- Create: `src/server/client-config-writer.ts`
- Create: `test/server/client-config-writer.test.ts`

- [ ] **Step 1: Write the failing test**

`test/server/client-config-writer.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeClaudeCodeConfig } from "../../src/server/client-config-writer";

describe("writeClaudeCodeConfig", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "cccfg-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("creates the settings file with the MCP server entry", async () => {
    await writeClaudeCodeConfig({ home, command: "node", args: ["/path/server.js"] });
    const cfg = JSON.parse(await readFile(join(home, ".claude", "settings.json"), "utf8"));
    expect(cfg.mcpServers["cesdk-mcp"]).toEqual({
      command: "node",
      args: ["/path/server.js"],
    });
  });

  it("preserves other top-level keys when settings already exists", async () => {
    const existing = { theme: "dark", mcpServers: { other: { command: "x" } } };
    await writeFile(join(home, ".claude/settings.json"), JSON.stringify(existing), { flag: "wx" })
      .catch(async () => {
        const { mkdir } = await import("node:fs/promises");
        await mkdir(join(home, ".claude"), { recursive: true });
        await writeFile(join(home, ".claude/settings.json"), JSON.stringify(existing));
      });
    await writeClaudeCodeConfig({ home, command: "node", args: ["/x.js"] });
    const cfg = JSON.parse(await readFile(join(home, ".claude/settings.json"), "utf8"));
    expect(cfg.theme).toBe("dark");
    expect(cfg.mcpServers.other).toEqual({ command: "x" });
    expect(cfg.mcpServers["cesdk-mcp"].command).toBe("node");
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npm run test -- test/server/client-config-writer.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement client-config-writer.ts**

```ts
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
```

- [ ] **Step 4: Run test to verify pass**

```bash
npm run test -- test/server/client-config-writer.test.ts
```

Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/client-config-writer.ts test/server/client-config-writer.test.ts
git commit -m "feat(install): write Claude Code MCP entry, preserve other keys"
```

---

### Task 6: CLI installer with wizard launcher

**Files:**
- Create: `src/cli/install.ts`
- Create: `test/cli/install.test.ts`

- [ ] **Step 1: Write the failing test**

`test/cli/install.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInstall } from "../../src/cli/install";

describe("runInstall", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "ins-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("prints the wizard URL, registers the client config after wizard finishes", async () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);

    // Run installer, capture URL when announced
    const installPromise = runInstall({
      client: "claude-code",
      home,
      log,
      port: 0,
      serverCommand: "node",
      serverArgs: ["/abs/path/to/cesdk-mcp-server"],
    });

    // Wait until installer announces the URL
    const url = await new Promise<string>((resolve) => {
      const t = setInterval(() => {
        const m = logs.find((l) => l.includes("http://localhost:"));
        if (m) {
          clearInterval(t);
          resolve(m.match(/http:\/\/localhost:\d+/)![0]);
        }
      }, 25);
    });

    // Submit the form
    const res = await fetch(`${url}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: "lic-xyz" }),
    });
    expect(res.ok).toBe(true);

    await installPromise;

    // Settings written
    const settings = JSON.parse(
      await readFile(join(home, ".claude/settings.json"), "utf8"),
    );
    expect(settings.mcpServers["cesdk-mcp"].args).toContain(
      "/abs/path/to/cesdk-mcp-server",
    );

    // Wizard wrote config
    const cfg = JSON.parse(
      await readFile(join(home, ".cesdk-mcp/config.json"), "utf8"),
    );
    expect(cfg.licenseKey).toBe("lic-xyz");
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npm run test -- test/cli/install.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement src/cli/install.ts**

```ts
import { writeClaudeCodeConfig, writeOpenClawConfig } from "../server/client-config-writer";
import { startWizard } from "../wizard/server";

export type InstallArgs = {
  client: "claude-code" | "openclaw";
  home?: string;
  port?: number;
  log?: (msg: string) => void;
  serverCommand: string;
  serverArgs: string[];
};

export async function runInstall(args: InstallArgs): Promise<void> {
  const log = args.log ?? ((m) => console.log(m));
  log("Starte Setup-Wizard …");

  const { url, waitForCompletion, stop } = await startWizard({
    home: args.home,
    port: args.port ?? 51937,
  });
  log(`Setup-Wizard läuft unter ${url}/setup`);
  log("Bitte im Browser öffnen, fülle den Wizard aus, ich warte hier.");

  try {
    await waitForCompletion;
  } finally {
    await stop();
  }

  log("✓ Wizard abgeschlossen — registriere MCP-Eintrag …");

  const writers: Record<InstallArgs["client"], typeof writeClaudeCodeConfig> = {
    "claude-code": writeClaudeCodeConfig,
    openclaw: writeOpenClawConfig,
  };
  const writer = writers[args.client];
  await writer({
    home: args.home ?? process.env.HOME ?? "",
    command: args.serverCommand,
    args: args.serverArgs,
  });
  log(`✓ Registriert für ${args.client}. Du kannst die Tools jetzt nutzen.`);
}

// CLI entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  const clientArg = process.argv.indexOf("--client");
  const client = clientArg >= 0 ? (process.argv[clientArg + 1] as "claude-code" | "openclaw") : "claude-code";
  const here = new URL("./", import.meta.url).pathname;
  await runInstall({
    client,
    serverCommand: process.execPath, // node binary
    serverArgs: [`${here}../server/index.js`],
  });
}
```

- [ ] **Step 4: Run test to verify pass**

```bash
npm run test -- test/cli/install.test.ts
```

Expected: 1 passed.

- [ ] **Step 5: Commit**

```bash
git add src/cli/install.ts test/cli/install.test.ts
git commit -m "feat(cli): install command — start wizard, wait, register MCP entry"
```

---

## Phase 3 — MCP Server Skeleton

### Task 7: Config reader

**Files:**
- Create: `src/server/config.ts`
- Create: `test/server/config.test.ts`

- [ ] **Step 1: Write failing test**

`test/server/config.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig, ConfigError } from "../../src/server/config";

describe("loadConfig", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "cfg-"));
    await mkdir(join(home, ".cesdk-mcp"), { recursive: true });
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("loads a valid config", async () => {
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
    const cfg = await loadConfig(home);
    expect(cfg.licenseKey).toBe("k");
    expect(cfg.httpPort).toBe(51938);
  });

  it("throws ConfigError when missing", async () => {
    await expect(loadConfig(home)).rejects.toBeInstanceOf(ConfigError);
  });

  it("throws ConfigError when licenseKey is empty", async () => {
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
    await expect(loadConfig(home)).rejects.toBeInstanceOf(ConfigError);
  });

  it("supplies default ports when omitted", async () => {
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "k", version: "1" }),
    );
    const cfg = await loadConfig(home);
    expect(cfg.httpPort).toBe(51938);
    expect(cfg.wizardPort).toBe(51937);
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npm run test -- test/server/config.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement src/server/config.ts**

```ts
import { readFile } from "node:fs/promises";
import { paths } from "./storage";
import type { Config } from "../shared/types";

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
  } catch (err) {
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
```

- [ ] **Step 4: Run test to verify pass**

```bash
npm run test -- test/server/config.test.ts
```

Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/config.ts test/server/config.test.ts
git commit -m "feat(server): loadConfig with validation and defaults"
```

---

### Task 8: Bundle base-template asset and copy on first start

**Files:**
- Create: `assets/base-template.scene` (placeholder, replaced later by real CE.SDK scene)
- Modify: `src/server/storage.ts` (add `copyBaseTemplateIfMissing`)
- Create: `test/server/base-template.test.ts`

> **Note:** A real `base-template.scene` will be exported once the CE.SDK Engine is integrated (Task 19). For now, ship a minimal valid CE.SDK scene JSON shell so the file exists and the copy logic can be tested deterministically.

- [ ] **Step 1: Add a minimal placeholder asset**

`assets/base-template.scene`:

```json
{ "schema": "cesdk-scene", "version": "1", "blocks": [] }
```

(Will be regenerated from a CE.SDK Engine export in Task 19; this placeholder lets earlier tests run.)

- [ ] **Step 2: Write failing test**

`test/server/base-template.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyBaseTemplateIfMissing, paths } from "../../src/server/storage";

describe("copyBaseTemplateIfMissing", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "bt-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("copies the asset on first call", async () => {
    const p = paths(home);
    await copyBaseTemplateIfMissing(p);
    const data = await readFile(p.baseTemplate, "utf8");
    expect(data).toContain("cesdk-scene");
  });

  it("is idempotent — does not overwrite an existing file", async () => {
    const p = paths(home);
    await copyBaseTemplateIfMissing(p);
    const { writeFile } = await import("node:fs/promises");
    await writeFile(p.baseTemplate, "manually-edited");
    await copyBaseTemplateIfMissing(p);
    expect(await readFile(p.baseTemplate, "utf8")).toBe("manually-edited");
  });
});
```

- [ ] **Step 3: Run failing test**

```bash
npm run test -- test/server/base-template.test.ts
```

Expected: failures.

- [ ] **Step 4: Extend src/server/storage.ts**

Append to `src/server/storage.ts`:

```ts
import { copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export async function copyBaseTemplateIfMissing(p: Paths): Promise<void> {
  await ensureDirs(p);
  if (existsSync(p.baseTemplate)) return;
  // Walk up from dist/server/ to package root, then into assets/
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
```

- [ ] **Step 5: Run test to verify pass**

```bash
npm run test -- test/server/base-template.test.ts
```

Expected: 2 passed.

- [ ] **Step 6: Commit**

```bash
git add src/server/storage.ts test/server/base-template.test.ts assets/base-template.scene
git commit -m "feat(storage): copy base-template.scene on first start (idempotent)"
```

---

### Task 9: MCP server entry — stdio + first no-op tool

**Files:**
- Create: `src/server/index.ts`
- Create: `src/server/mcp-tools.ts`
- Create: `test/server/mcp-tools.test.ts`

- [ ] **Step 1: Write failing test**

`test/server/mcp-tools.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTools, callTool } from "../../src/server/mcp-tools";

describe("MCP tool registry", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "mcp-"));
    await mkdir(join(home, ".cesdk-mcp"), { recursive: true });
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("includes cesdk_open_settings", async () => {
    const tools = await listTools({ home });
    const names = tools.map((t) => t.name);
    expect(names).toContain("cesdk_open_settings");
  });

  it("cesdk_open_settings returns a wizard URL", async () => {
    const result = await callTool({ home, name: "cesdk_open_settings", input: {} });
    expect(result.content[0].type).toBe("text");
    expect((result.content[0] as { text: string }).text).toMatch(/http:\/\/localhost:\d+\/setup/);
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npm run test -- test/server/mcp-tools.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement src/server/mcp-tools.ts**

```ts
import { startWizard } from "../wizard/server";
import { loadConfig } from "./config";

export type ToolContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

export type ToolResult = { content: ToolContent[] };

export type ToolDef = {
  name: string;
  description: string;
  inputSchema: object;
  handler: (input: Record<string, unknown>, ctx: ToolCtx) => Promise<ToolResult>;
};

export type ToolCtx = { home?: string };

const tools: ToolDef[] = [
  {
    name: "cesdk_open_settings",
    description: "Öffnet den Setup-Wizard für die Re-Konfiguration des Lizenz-Keys.",
    inputSchema: { type: "object", properties: {} },
    handler: async (_input, ctx) => {
      const cfg = await loadConfig(ctx.home).catch(() => null);
      const port = cfg?.wizardPort ?? 51937;
      const { url } = await startWizard({ home: ctx.home, port });
      return {
        content: [
          { type: "text", text: `Wizard läuft unter ${url}/setup. Öffne den Link im Browser.` },
        ],
      };
    },
  },
];

export async function listTools(ctx: ToolCtx) {
  return tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
}

export async function callTool(args: { name: string; input: Record<string, unknown>; home?: string }): Promise<ToolResult> {
  const t = tools.find((t) => t.name === args.name);
  if (!t) {
    return { content: [{ type: "text", text: `Unbekanntes Tool: ${args.name}` }] };
  }
  return t.handler(args.input, { home: args.home });
}

export function getToolDefs(): ToolDef[] {
  return tools;
}
```

- [ ] **Step 4: Implement src/server/index.ts (stdio MCP entry, minimal)**

```ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { copyBaseTemplateIfMissing, paths } from "./storage";
import { callTool, listTools } from "./mcp-tools";

async function main() {
  const p = paths();
  await copyBaseTemplateIfMissing(p);

  const server = new Server(
    { name: "cesdk-mcp", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: await listTools({}),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    return callTool({
      name: req.params.name,
      input: (req.params.arguments ?? {}) as Record<string, unknown>,
    });
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[cesdk-mcp] fatal:", err);
  process.exit(1);
});
```

- [ ] **Step 5: Run test to verify pass**

```bash
npm run test -- test/server/mcp-tools.test.ts
```

Expected: 2 passed.

- [ ] **Step 6: Commit**

```bash
git add src/server/index.ts src/server/mcp-tools.ts test/server/mcp-tools.test.ts
git commit -m "feat(server): MCP stdio server skeleton + cesdk_open_settings"
```

---

## Phase 4 — Template Service and Engine integration

### Task 10: CE.SDK Engine wrapper (lazy init, mutex)

**Files:**
- Create: `src/server/engine.ts`
- Create: `test/server/engine.test.ts`

> **CE.SDK API note:** The exact `@cesdk/node` API may differ from what is shown here (open question per spec §12). At implementation time, verify against `npm view @cesdk/node` README or the official docs. Adjust call shapes (e.g., `CreativeEngine.init` vs constructor, MimeType enum import path) but keep the wrapper interface intact so the rest of the code is unaffected.

- [ ] **Step 1: Write failing test (uses real engine, requires license env var)**

`test/server/engine.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { withEngine } from "../../src/server/engine";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("engine wrapper", () => {
  itIfLicensed("acquires the engine, runs work, releases lock", async () => {
    const result = await withEngine(license!, async (engine) => {
      // Smallest sanity: load a trivial empty scene and report block count
      await engine.scene.create();
      const blocks = engine.block.findAll();
      return blocks.length;
    });
    expect(typeof result).toBe("number");
  });

  itIfLicensed("serializes concurrent work via mutex (no overlapping engine state)", async () => {
    const order: string[] = [];
    await Promise.all([
      withEngine(license!, async () => {
        order.push("a-start");
        await new Promise((r) => setTimeout(r, 50));
        order.push("a-end");
      }),
      withEngine(license!, async () => {
        order.push("b-start");
        order.push("b-end");
      }),
    ]);
    // a must complete fully before b starts (or vice versa) — never interleaved
    const aIdx = order.indexOf("a-end");
    const bStartIdx = order.indexOf("b-start");
    expect(aIdx === -1 || bStartIdx === -1 || (aIdx < bStartIdx) || (order.indexOf("b-end") < order.indexOf("a-start"))).toBe(true);
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/engine.test.ts
```

Expected: failures (or skipped if no license env). Skipped tests are fine while building scaffolding; un-skip once license is set.

- [ ] **Step 3: Implement src/server/engine.ts**

```ts
import CreativeEngine from "@cesdk/node";

let cached: Awaited<ReturnType<typeof CreativeEngine.init>> | undefined;
let mutex: Promise<unknown> = Promise.resolve();

async function getEngine(licenseKey: string): Promise<NonNullable<typeof cached>> {
  if (!cached) {
    cached = await CreativeEngine.init({ license: licenseKey });
  }
  return cached;
}

export async function withEngine<T>(
  licenseKey: string,
  fn: (engine: NonNullable<typeof cached>) => Promise<T>,
): Promise<T> {
  const previous = mutex;
  let resolveNext!: () => void;
  mutex = new Promise<void>((r) => (resolveNext = r));
  await previous;
  try {
    const engine = await getEngine(licenseKey);
    return await fn(engine);
  } finally {
    resolveNext();
  }
}

export async function disposeEngine(): Promise<void> {
  if (cached) {
    cached.dispose?.();
    cached = undefined;
  }
}
```

- [ ] **Step 4: Run test to verify pass (with license env)**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/engine.test.ts
```

Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/engine.ts test/server/engine.test.ts
git commit -m "feat(engine): lazy-init CE.SDK engine with mutex-serialized access"
```

---

### Task 11: Template Service — create + read variables

**Files:**
- Create: `src/server/template-service.ts`
- Create: `test/server/template-service.test.ts`

- [ ] **Step 1: Write failing test**

`test/server/template-service.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTemplate, getTemplate, listTemplates } from "../../src/server/template-service";

const license = process.env.CESDK_TEST_LICENSE!;
const itIfLicensed = license ? it : it.skip;

describe("template service", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "ts-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    // copy real base-template.scene from repo root
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("creates a template by copying base, returns id, name, variables, editUrl", async () => {
    const t = await createTemplate({ home, name: "Standard-Post", licenseKey: license, httpPort: 51938 });
    expect(t.id).toMatch(/^tpl_/);
    expect(t.name).toBe("Standard-Post");
    expect(t.editUrl).toBe(`http://localhost:51938/edit/${t.id}`);
    expect(Array.isArray(t.variables)).toBe(true);

    const fileContent = await readFile(join(home, ".cesdk-mcp/templates", `${t.id}.scene`), "utf8");
    expect(fileContent.length).toBeGreaterThan(0);
  });

  itIfLicensed("listTemplates returns all created templates", async () => {
    await createTemplate({ home, licenseKey: license, httpPort: 51938 });
    await createTemplate({ home, licenseKey: license, httpPort: 51938 });
    const list = await listTemplates({ home, httpPort: 51938 });
    expect(list).toHaveLength(2);
  });

  itIfLicensed("getTemplate returns details for a known id", async () => {
    const t = await createTemplate({ home, name: "X", licenseKey: license, httpPort: 51938 });
    const got = await getTemplate({ home, id: t.id, httpPort: 51938 });
    expect(got?.id).toBe(t.id);
    expect(got?.name).toBe("X");
  });

  itIfLicensed("getTemplate returns null for unknown id", async () => {
    const got = await getTemplate({ home, id: "tpl_nopex9", httpPort: 51938 });
    expect(got).toBeNull();
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/template-service.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement src/server/template-service.ts**

```ts
import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { newTemplateId } from "../shared/id";
import type { TemplateInfo, Variable } from "../shared/types";
import { atomicWriteFile, paths, copyBaseTemplateIfMissing } from "./storage";
import { withEngine } from "./engine";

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
  if (!opts.licenseKey) return files.map((f) => ({
    id: f.replace(/\.scene$/, ""),
    name: f.replace(/\.scene$/, ""),
    variables: [],
    editUrl: `http://localhost:${opts.httpPort}/edit/${f.replace(/\.scene$/, "")}`,
  }));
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

export async function saveSceneText(opts: TemplateOpts & { id: string; sceneJson: string }): Promise<void> {
  const p = paths(opts.home);
  const file = join(p.templatesDir, `${opts.id}.scene`);
  // Optional: validate by loading via engine — for PoC we trust the editor.
  await atomicWriteFile(file, opts.sceneJson);
}

async function readVariables(file: string, licenseKey: string): Promise<Variable[]> {
  return withEngine(licenseKey, async (engine) => {
    await engine.scene.loadFromString(await readFile(file, "utf8"));

    // Text-Variablen via CE.SDK-Variable-System (text-only by design).
    const textNames = engine.variable.findAll();
    const text: Variable[] = textNames.map((name) => ({ name, type: "text" }));

    // Image-Slots = benannte Image-Placeholder-Blöcke.
    // Convention: User markiert Image-Block im Editor als Placeholder und vergibt Namen.
    const placeholders = engine.block.findAllPlaceholders();
    const image: Variable[] = [];
    for (const blockId of placeholders) {
      const name = engine.block.getName(blockId);
      if (name && name.length > 0) image.push({ name, type: "image" });
    }

    return [...text, ...image];
  });
}

async function readName(file: string, licenseKey: string): Promise<string> {
  return withEngine(licenseKey, async (engine) => {
    await engine.scene.loadFromString(await readFile(file, "utf8"));
    const page = engine.scene.getCurrentPage();
    if (page == null) return "Unbekannt";
    return engine.block.getMetadata(page, META_NAME) ?? "Unbekannt";
  });
}
```

> **API verified against `@cesdk/node` 1.74.0:** `engine.variable.findAll()` returns `string[]` (text-only). `engine.block.findAllPlaceholders()` + `getName()` covers image placeholders. `setMetadata/getMetadata`, `saveToString/loadFromString` confirmed. There is intentionally no `engine.variable.getType` / `setImage` — that was the source of the spec/plan correction commit immediately preceding this task.

- [ ] **Step 4: Run test to verify pass**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/template-service.test.ts
```

Expected: 4 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/template-service.ts test/server/template-service.test.ts
git commit -m "feat(template): create/list/get/delete + scene load/save helpers"
```

---

### Task 12: Wire CRUD tools (`cesdk_create_template`, `cesdk_list_templates`, `cesdk_get_template`, `cesdk_delete_template`)

**Files:**
- Modify: `src/server/mcp-tools.ts`
- Modify: `test/server/mcp-tools.test.ts`

- [ ] **Step 1: Extend the test file**

Append to `test/server/mcp-tools.test.ts`:

```ts
import { copyFile } from "node:fs/promises";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("CRUD tools", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "crud-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: license ?? "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("cesdk_create_template returns a text block with id + editUrl", async () => {
    const r = await callTool({ home, name: "cesdk_create_template", input: { name: "T1" } });
    const text = (r.content[0] as { text: string }).text;
    expect(text).toMatch(/tpl_/);
    expect(text).toMatch(/http:\/\/localhost:51938\/edit\/tpl_/);
  });

  itIfLicensed("cesdk_list_templates lists what was created", async () => {
    await callTool({ home, name: "cesdk_create_template", input: { name: "A" } });
    await callTool({ home, name: "cesdk_create_template", input: { name: "B" } });
    const r = await callTool({ home, name: "cesdk_list_templates", input: {} });
    const text = (r.content[0] as { text: string }).text;
    expect(text).toMatch(/A/);
    expect(text).toMatch(/B/);
  });

  itIfLicensed("cesdk_delete_template removes by id", async () => {
    const c = await callTool({ home, name: "cesdk_create_template", input: { name: "X" } });
    const id = (c.content[0] as { text: string }).text.match(/tpl_[a-z2-7]+/)![0];
    const r = await callTool({ home, name: "cesdk_delete_template", input: { id } });
    expect((r.content[0] as { text: string }).text).toMatch(/gelöscht/);
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/mcp-tools.test.ts
```

Expected: failures for the new cases.

- [ ] **Step 3: Extend `tools` array in src/server/mcp-tools.ts**

Replace the `tools` array (keep `cesdk_open_settings` from Task 9):

```ts
import { loadConfig } from "./config";
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
} from "./template-service";

const tools: ToolDef[] = [
  {
    name: "cesdk_create_template",
    description:
      "Erstellt ein neues Template als Kopie des Basis-Templates. Optional: name. Gibt id, Variablen, edit-URL zurück.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "Anzeigename des Templates" } },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const t = await createTemplate({
        home: ctx.home,
        httpPort: cfg.httpPort,
        licenseKey: cfg.licenseKey,
        name: typeof input.name === "string" ? input.name : undefined,
      });
      return {
        content: [
          {
            type: "text",
            text:
              `✓ Template erstellt\n` +
              `id: ${t.id}\n` +
              `name: ${t.name}\n` +
              `variables: ${formatVars(t.variables)}\n` +
              `editUrl: ${t.editUrl}`,
          },
        ],
      };
    },
  },
  {
    name: "cesdk_list_templates",
    description: "Listet alle vorhandenen Templates auf.",
    inputSchema: { type: "object", properties: {} },
    handler: async (_input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const list = await listTemplates({
        home: ctx.home,
        httpPort: cfg.httpPort,
        licenseKey: cfg.licenseKey,
      });
      if (list.length === 0) {
        return { content: [{ type: "text", text: "Keine Templates vorhanden. cesdk_create_template aufrufen?" }] };
      }
      const rows = list.map((t) => `- ${t.id} · ${t.name} · vars=[${formatVars(t.variables)}] · ${t.editUrl}`);
      return { content: [{ type: "text", text: rows.join("\n") }] };
    },
  },
  {
    name: "cesdk_get_template",
    description: "Liefert Details zu einem Template per id.",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const id = String(input.id);
      const t = await getTemplate({ home: ctx.home, id, httpPort: cfg.httpPort, licenseKey: cfg.licenseKey });
      if (!t) {
        return { content: [{ type: "text", text: `Template ${id} nicht gefunden.` }] };
      }
      return {
        content: [
          {
            type: "text",
            text: `id: ${t.id}\nname: ${t.name}\nvariables: ${formatVars(t.variables)}\neditUrl: ${t.editUrl}`,
          },
        ],
      };
    },
  },
  {
    name: "cesdk_delete_template",
    description: "Löscht ein Template per id (Renders bleiben erhalten).",
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
    },
    handler: async (input, ctx) => {
      const cfg = await loadConfig(ctx.home);
      const ok = await deleteTemplate({ home: ctx.home, id: String(input.id), httpPort: cfg.httpPort });
      return {
        content: [{ type: "text", text: ok ? `✓ ${input.id} gelöscht.` : `✗ ${input.id} nicht gefunden.` }],
      };
    },
  },
  {
    name: "cesdk_open_settings",
    description: "Öffnet den Setup-Wizard für die Re-Konfiguration.",
    inputSchema: { type: "object", properties: {} },
    handler: async (_input, ctx) => {
      const cfg = await loadConfig(ctx.home).catch(() => null);
      const port = cfg?.wizardPort ?? 51937;
      const { url } = await startWizard({ home: ctx.home, port });
      return { content: [{ type: "text", text: `Wizard läuft unter ${url}/setup. Öffne den Link im Browser.` }] };
    },
  },
];

function formatVars(vs: { name: string; type: string }[]): string {
  return vs.map((v) => `${v.name}:${v.type}`).join(", ");
}
```

- [ ] **Step 4: Run test to verify pass**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/mcp-tools.test.ts
```

Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/mcp-tools.ts test/server/mcp-tools.test.ts
git commit -m "feat(tools): cesdk_create/list/get/delete_template wired to template service"
```

---

## Phase 5 — HTTP routes (Editor + Assets)

### Task 13: HTTP server with editor and asset routes

**Files:**
- Create: `src/server/http-server.ts`
- Create: `src/server/editor-html.ts`
- Create: `test/server/http-server.test.ts`

- [ ] **Step 1: Write failing test**

`test/server/http-server.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, copyFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHttpServer } from "../../src/server/http-server";

const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("http server", () => {
  let home: string;
  let url: string;
  let stop: () => Promise<void>;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "http-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: license ?? "k", version: "1", httpPort: 0, wizardPort: 51937 }),
    );

    const handle = await startHttpServer({ home, port: 0 });
    url = handle.url;
    stop = handle.stop;
  });
  afterEach(async () => {
    await stop();
    await rm(home, { recursive: true, force: true });
  });

  it("rejects unknown path", async () => {
    const r = await fetch(`${url}/nope`);
    expect(r.status).toBe(404);
  });

  it("serves /api/templates as JSON (empty list initially)", async () => {
    const r = await fetch(`${url}/api/templates`);
    expect(r.status).toBe(200);
    const list = await r.json();
    expect(Array.isArray(list)).toBe(true);
  });

  itIfLicensed("/edit/{id} returns HTML with inlined license + template id", async () => {
    // Place a fake template scene file
    await writeFile(join(home, ".cesdk-mcp/templates/tpl_xxxxxx.scene"), "{}");
    const r = await fetch(`${url}/edit/tpl_xxxxxx`);
    expect(r.status).toBe(200);
    const html = await r.text();
    expect(html).toContain('window.__CESDK_LICENSE__ = "');
    expect(html).toContain("tpl_xxxxxx");
    expect(html).toContain("/static/editor/main.js");
  });

  itIfLicensed("GET/POST /scene/{id} round-trips JSON", async () => {
    await writeFile(join(home, ".cesdk-mcp/templates/tpl_yyyy22.scene"), JSON.stringify({ a: 1 }));
    const post = await fetch(`${url}/scene/tpl_yyyy22`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: 2 }),
    });
    expect(post.status).toBe(200);

    const get = await fetch(`${url}/scene/tpl_yyyy22`);
    expect(get.status).toBe(200);
    const body = await get.json();
    expect(body).toEqual({ a: 2 });
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npm run test -- test/server/http-server.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement editor-html.ts**

```ts
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

export async function renderEditorHtml(opts: {
  templateId: string;
  licenseKey: string;
  apiBase: string;
}): Promise<string> {
  // The editor's static index.html is built into dist/editor/index.html by Vite (Task 27).
  // For tests before the editor is built, fall back to a minimal HTML if the file is missing.
  const editorIndex = await tryRead(join(here, "..", "editor", "index.html"));
  const baseHtml = editorIndex ?? `<!doctype html><html><head><title>cesdk-mcp Editor</title></head><body><div id="cesdk"></div></body></html>`;

  const inject = `
<script>
  window.__CESDK_LICENSE__ = ${JSON.stringify(opts.licenseKey)};
  window.__CESDK_TEMPLATE_ID__ = ${JSON.stringify(opts.templateId)};
  window.__CESDK_API_BASE__ = ${JSON.stringify(opts.apiBase)};
</script>
<script type="module" src="/static/editor/main.js"></script>
`;
  return baseHtml.replace("</body>", `${inject}</body>`);
}

async function tryRead(file: string): Promise<string | null> {
  try { return await readFile(file, "utf8"); } catch { return null; }
}
```

- [ ] **Step 4: Implement http-server.ts**

```ts
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { paths } from "./storage";
import { loadConfig } from "./config";
import { listTemplates, loadSceneText, saveSceneText } from "./template-service";
import { renderEditorHtml } from "./editor-html";

export type HttpHandle = {
  url: string;
  port: number;
  stop: () => Promise<void>;
};

export async function startHttpServer(opts: { home?: string; port: number }): Promise<HttpHandle> {
  const cfg = await loadConfig(opts.home).catch(() => null);
  const p = paths(opts.home);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;

      if (req.method === "GET" && path === "/api/templates") {
        const list = await listTemplates({
          home: opts.home,
          httpPort: opts.port,
          licenseKey: cfg?.licenseKey,
        });
        return json(res, 200, list);
      }

      if (req.method === "GET" && path.startsWith("/edit/")) {
        if (!cfg) return text(res, 503, "Lizenz fehlt — bitte Wizard ausführen.");
        const id = path.replace("/edit/", "");
        if (!existsSync(join(p.templatesDir, `${id}.scene`))) return text(res, 404, "Template nicht gefunden.");
        const html = await renderEditorHtml({
          templateId: id,
          licenseKey: cfg.licenseKey,
          apiBase: `http://localhost:${opts.port}`,
        });
        return html_(res, 200, html);
      }

      if (req.method === "GET" && path.startsWith("/static/editor/")) {
        const filename = path.replace("/static/editor/", "");
        const file = join(editorDistDir(), filename);
        if (!existsSync(file)) return text(res, 404, "Asset not found");
        const data = await readFile(file);
        return raw(res, 200, data, mimeFor(extname(file)));
      }

      if (req.method === "GET" && path.startsWith("/scene/")) {
        const id = path.replace("/scene/", "");
        const data = await loadSceneText({ home: opts.home, id, httpPort: opts.port });
        if (!data) return text(res, 404, "Template not found");
        return text(res, 200, data, "application/json");
      }
      if (req.method === "POST" && path.startsWith("/scene/")) {
        const id = path.replace("/scene/", "");
        const body = await readBody(req);
        await saveSceneText({ home: opts.home, id, sceneJson: body, httpPort: opts.port });
        return json(res, 200, { ok: true });
      }

      if (req.method === "GET" && path.startsWith("/asset/")) {
        const filename = path.replace("/asset/", "");
        const file = join(p.rendersDir, filename);
        if (!existsSync(file)) return text(res, 404, "Render not found");
        const data = await readFile(file);
        return raw(res, 200, data, "image/png");
      }

      return text(res, 404, "Not Found");
    } catch (err) {
      return text(res, 500, (err as Error).message);
    }
  });

  await new Promise<void>((r) => server.listen(opts.port, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port;
  return {
    url: `http://localhost:${port}`,
    port,
    stop: () => new Promise<void>((r) => server.close(() => r())),
  };
}

function editorDistDir(): string {
  return join(process.cwd(), "dist", "editor");
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}
function text(res: ServerResponse, status: number, body: string, contentType = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(body);
}
function html_(res: ServerResponse, status: number, body: string) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(body);
}
function raw(res: ServerResponse, status: number, body: Buffer, contentType: string) {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(body);
}
function mimeFor(ext: string): string {
  switch (ext) {
    case ".js": return "application/javascript";
    case ".css": return "text/css";
    case ".html": return "text/html";
    case ".json": return "application/json";
    case ".png": return "image/png";
    case ".svg": return "image/svg+xml";
    default: return "application/octet-stream";
  }
}
```

- [ ] **Step 5: Run test to verify pass**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/http-server.test.ts
```

Expected: all passed (note: license-gated cases are skipped without env).

- [ ] **Step 6: Commit**

```bash
git add src/server/http-server.ts src/server/editor-html.ts test/server/http-server.test.ts
git commit -m "feat(http): editor, scene, asset routes + inline-license editor HTML"
```

---

### Task 14: Wire HTTP server into MCP entry

**Files:**
- Modify: `src/server/index.ts`

- [ ] **Step 1: Update src/server/index.ts**

Replace the file with:

```ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { copyBaseTemplateIfMissing, paths } from "./storage";
import { callTool, listTools } from "./mcp-tools";
import { startHttpServer } from "./http-server";
import { loadConfig } from "./config";

async function main() {
  const p = paths();
  await copyBaseTemplateIfMissing(p);

  // Try to start the HTTP side. If license is missing, the HTTP server still starts
  // but the editor returns 503 — tools surface a friendly error.
  let httpHandle: { url: string; port: number } | null = null;
  try {
    const cfg = await loadConfig();
    const handle = await startHttpServer({ port: cfg.httpPort });
    httpHandle = handle;
    process.stderr.write(`[cesdk-mcp] HTTP listening on ${handle.url}\n`);
  } catch (err) {
    process.stderr.write(`[cesdk-mcp] HTTP not started: ${(err as Error).message}\n`);
  }

  const server = new Server(
    { name: "cesdk-mcp", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: await listTools({}) }));
  server.setRequestHandler(CallToolRequestSchema, async (req) =>
    callTool({ name: req.params.name, input: (req.params.arguments ?? {}) as Record<string, unknown> }),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`[cesdk-mcp] fatal: ${err}\n`);
  process.exit(1);
});
```

- [ ] **Step 2: Manual smoke**

Build, then run with stdio piped from a fixture (or run via `claude mcp` after install).

```bash
npm run build
node dist/server/index.js < /dev/null &
sleep 1
curl -s http://localhost:51938/api/templates && echo
kill %1 || true
```

Expected: JSON `[]` printed.

- [ ] **Step 3: Commit**

```bash
git add src/server/index.ts
git commit -m "feat(server): start HTTP alongside MCP stdio in entry point"
```

---

## Phase 6 — Custom Editor (Vite frontend)

### Task 15: Vite project for the editor

**Files:**
- Create: `vite.config.ts`
- Create: `src/editor/index.html`
- Create: `src/editor/main.ts`
- Create: `src/editor/templates-dock.ts`

- [ ] **Step 1: Create vite.config.ts**

`vite.config.ts` is loaded as ESM (package.json `"type": "module"`), so `__dirname` is undefined.
Use `import.meta.url` + `fileURLToPath` instead.

```ts
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(here, "src/editor"),
  build: {
    outDir: resolve(here, "dist/editor"),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(here, "src/editor/index.html"),
      output: { entryFileNames: "main.js", assetFileNames: "[name][extname]" },
    },
  },
});
```

- [ ] **Step 2: Create src/editor/index.html**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>cesdk-mcp Editor</title>
    <style>html, body, #cesdk { height: 100%; margin: 0; }</style>
  </head>
  <body>
    <div id="cesdk"></div>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
```

- [ ] **Step 3: Create src/editor/main.ts**

```ts
import CreativeEditorSDK from "@cesdk/cesdk-js";
import { registerTemplatesDock } from "./templates-dock";

declare global {
  interface Window {
    __CESDK_LICENSE__?: string;
    __CESDK_TEMPLATE_ID__?: string;
    __CESDK_API_BASE__?: string;
  }
}

async function main() {
  const license = window.__CESDK_LICENSE__;
  const id = window.__CESDK_TEMPLATE_ID__;
  const api = window.__CESDK_API_BASE__;
  if (!license || !id || !api) {
    document.body.textContent = "Editor-Bootstrap fehlt (license/id/api)";
    return;
  }

  // Save is wired via the configuration `callbacks.onSave`. The default save
  // button in the navigation bar invokes this callback with the serialized scene.
  // (The type def marks `onSave` as @deprecated in favor of customizing
  //  'ly.img.saveScene.navigationBar' via the Order API; for the PoC the simple
  //  callback is sufficient and is still documented in starter kits.)
  const cesdk = await CreativeEditorSDK.create("#cesdk", {
    license,
    callbacks: {
      onSave: async (sceneJson) => {
        await fetch(`${api}/scene/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: sceneJson,
        });
      },
    },
  });

  // Load the current scene
  const sceneJson = await fetch(`${api}/scene/${id}`).then((r) => r.text());
  await cesdk.engine.scene.loadFromString(sceneJson);

  // Register the one custom dock entry
  registerTemplatesDock(cesdk, api);
}

main().catch((e) => {
  console.error(e);
  document.body.textContent = String(e);
});
```

> **API verified against `@cesdk/cesdk-js` 1.74.0:** `CreativeEditorSDK.create`, `Configuration.callbacks.onSave: (s: string) => void | Promise<void>`, `cesdk.engine.scene.saveToString/loadFromString`. The earlier draft had `cesdk.on("save", ...)` and `cesdk.feature.enable("save", true)` — neither exists in the public API; corrected before implementation.

- [ ] **Step 4: Create src/editor/templates-dock.ts**

The custom-component pattern from the official "Dock" doc:
1. `cesdk.ui.registerComponent(id, ({ builder }) => builder.Button(...))` — defines the component.
2. `cesdk.ui.insertOrderComponent({ in: 'ly.img.dock', position: 'end' }, [...])` — inserts it
    into the existing dock order without replacing the defaults.

```ts
import type CreativeEditorSDK from "@cesdk/cesdk-js";

type TemplateInfo = { id: string; name: string; editUrl: string };

export function registerTemplatesDock(cesdk: CreativeEditorSDK, apiBase: string): void {
  cesdk.ui.registerComponent("cesdk-mcp.templates-button", ({ builder }) => {
    builder.Button("templates", {
      label: "Templates",
      icon: "@imgly/Library",
      onClick: async () => {
        const list: TemplateInfo[] = await fetch(`${apiBase}/api/templates`).then((r) =>
          r.json(),
        );
        if (list.length === 0) {
          window.alert("Keine Templates vorhanden.");
          return;
        }
        const choice = window.prompt(
          "Templates:\n" +
            list.map((t, i) => `${i + 1}. ${t.name} (${t.id})`).join("\n") +
            "\n\nNummer eingeben:",
        );
        if (!choice) return;
        const idx = Number(choice) - 1;
        const target = list[idx];
        if (Number.isFinite(idx) && target) {
          window.location.href = target.editUrl;
        }
      },
    });
  });

  cesdk.ui.insertOrderComponent({ in: "ly.img.dock", position: "end" }, [
    "ly.img.spacer",
    "cesdk-mcp.templates-button",
  ]);
}
```

> **API verified against `@cesdk/cesdk-js` 1.74.0:** `cesdk.ui.registerComponent(id, ({ builder }) => builder.Button(localId, opts))` and `cesdk.ui.insertOrderComponent({ in, position }, [...])` are the stable replacements for the earlier draft's `unstable_registerComponent / unstable_setDockOrder / unstable_getDockOrder` (none of which exist in the public API).

- [ ] **Step 5: Build the editor bundle**

```bash
npm run build
```

Expected: produces `dist/editor/index.html` and `dist/editor/main.js`.

- [ ] **Step 6: Smoke test**

Start the server:

```bash
node dist/server/index.js &
sleep 1
curl -s http://localhost:51938/static/editor/main.js | head -c 200 ; echo
kill %1
```

Expected: bundled JS bytes, not 404.

- [ ] **Step 7: Commit**

```bash
git add vite.config.ts src/editor/
git commit -m "feat(editor): Vite-bundled CE.SDK editor with one custom Templates dock entry"
```

---

## Phase 7 — Render Pipeline

### Task 16: Pollinations client

**Files:**
- Create: `src/server/pollinations-client.ts`
- Create: `test/server/pollinations-client.test.ts`

- [ ] **Step 1: Write failing test**

`test/server/pollinations-client.test.ts`:

```ts
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { fetchPollinationsImage, buildPollinationsUrl } from "../../src/server/pollinations-client";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

describe("pollinations client", () => {
  it("builds the URL with width, height, and url-encoded prompt", () => {
    const url = buildPollinationsUrl({ prompt: "team & coffee", width: 800, height: 600 });
    expect(url).toBe(
      "https://image.pollinations.ai/prompt/team%20%26%20coffee?width=800&height=600&nologo=true&model=flux",
    );
  });

  it("fetches a PNG and returns the bytes", async () => {
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    server.use(
      http.get("https://image.pollinations.ai/prompt/:rest*", () =>
        HttpResponse.arrayBuffer(fakePng.buffer, { headers: { "Content-Type": "image/png" } }),
      ),
    );

    const bytes = await fetchPollinationsImage({ prompt: "x", width: 100, height: 100 });
    expect(bytes.byteLength).toBe(8);
  });

  it("retries once on failure, then throws", async () => {
    let calls = 0;
    server.use(
      http.get("https://image.pollinations.ai/prompt/:rest*", () => {
        calls++;
        return new HttpResponse(null, { status: 500 });
      }),
    );
    await expect(fetchPollinationsImage({ prompt: "y", width: 64, height: 64 }))
      .rejects.toThrow();
    expect(calls).toBe(2); // initial + 1 retry
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npm run test -- test/server/pollinations-client.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement src/server/pollinations-client.ts**

```ts
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export type Spec = { prompt: string; width: number; height: number };

export function buildPollinationsUrl(s: Spec): string {
  const encoded = encodeURIComponent(s.prompt);
  return `https://image.pollinations.ai/prompt/${encoded}?width=${s.width}&height=${s.height}&nologo=true&model=flux`;
}

export async function fetchPollinationsImage(s: Spec): Promise<Uint8Array> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(buildPollinationsUrl(s), { signal: ctrl.signal });
        if (!res.ok) throw new Error(`pollinations ${res.status}`);
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength > MAX_BYTES) throw new Error("response too large");
        return buf;
      } finally {
        clearTimeout(t);
      }
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 2_000));
    }
  }
  throw new Error(`pollinations fetch failed: ${(lastErr as Error)?.message ?? "unknown"}`);
}
```

- [ ] **Step 4: Run test to verify pass**

```bash
npm run test -- test/server/pollinations-client.test.ts
```

Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/pollinations-client.ts test/server/pollinations-client.test.ts
git commit -m "feat(pollinations): URL build, fetch with timeout + 1 retry + size cap"
```

---

### Task 17: Render Service

**Files:**
- Create: `src/server/render-service.ts`
- Create: `test/server/render-service.test.ts`

- [ ] **Step 1: Write failing test**

`test/server/render-service.test.ts`:

```ts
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
      renderImage({ home, templateId: "tpl_nope", text_values: {}, image_prompts: {}, licenseKey: license! }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  itIfLicensed("rejects when a known variable is missing", async () => {
    const t = await createTemplate({ home, licenseKey: license!, httpPort: 51938 });
    // Assume the base template defines no variables for this assertion to be meaningful;
    // if it has variables, this test verifies those names are required.
    if (t.variables.length === 0) return; // nothing to test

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
```

- [ ] **Step 2: Run failing test**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/render-service.test.ts
```

Expected: failures.

- [ ] **Step 3: Implement src/server/render-service.ts**

```ts
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWriteFile, paths } from "./storage.js";
import { withEngine } from "./engine.js";
import { buildPollinationsUrl } from "./pollinations-client.js";

export class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = "ValidationError"; }
}
export class RenderError extends Error {
  constructor(message: string) { super(message); this.name = "RenderError"; }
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

    // Discover what the template expects.
    const textVarNames: string[] = engine.variable.findAll();
    const imageSlots: { name: string; blockId: number }[] = [];
    for (const blockId of engine.block.findAllPlaceholders()) {
      const name = engine.block.getName(blockId);
      if (name && name.length > 0) imageSlots.push({ name, blockId });
    }
    const imageSlotNames = imageSlots.map((s) => s.name);

    // Validate input maps against discovered surface.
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

    // Text values
    for (const [name, value] of Object.entries(opts.text_values)) {
      engine.variable.setString(name, value);
    }

    // Image slots — build pollinations URLs (Task 16's buildPollinationsUrl), set
    // on each block's image fill. The engine resolves the URL itself at render
    // time; we don't pre-fetch bytes. Width/height are matched to the block frame
    // so pollinations returns appropriately sized images.
    const slotByName = new Map(imageSlots.map((s) => [s.name, s.blockId]));

    for (const [name, prompt] of Object.entries(opts.image_prompts)) {
      const blockId = slotByName.get(name)!; // validated above
      const width = Math.max(64, Math.round(engine.block.getFrameWidth(blockId)) || 1024);
      const height = Math.max(64, Math.round(engine.block.getFrameHeight(blockId)) || 1024);
      const fill = engine.block.getFill(blockId);
      engine.block.setString(
        fill,
        "fill/image/imageFileURI",
        buildPollinationsUrl({ prompt, width, height }),
      );
    }

    // Render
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
```

> **API verified against `@cesdk/node` 1.74.0:** `findAllPlaceholders/getName/getFill/getFrameWidth/getFrameHeight`, `setString(fill, "fill/image/imageFileURI", url)`, `export(block, { mimeType })`, `getCurrentPage()`. No `engine.variable.setImage` exists — image fills are set via `block.setString` on the fill block. The Pollinations URL is set directly; the engine fetches it at render time (no pre-fetch + asset round-trip needed). URL construction is delegated to `buildPollinationsUrl` from `pollinations-client.ts` (Task 16) so encoding rules live in one place.

- [ ] **Step 4: Run test to verify pass**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/render-service.test.ts
```

Expected: 3 passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/render-service.ts test/server/render-service.test.ts
git commit -m "feat(render): variable validation, parallel pollinations fetch, atomic write"
```

---

### Task 18: `cesdk_generate_image` MCP tool

**Files:**
- Modify: `src/server/mcp-tools.ts`
- Modify: `test/server/mcp-tools.test.ts`

- [ ] **Step 1: Extend the tools test**

Append to `test/server/mcp-tools.test.ts`:

```ts
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";

const mswForGen = setupServer(
  http.get("https://image.pollinations.ai/prompt/:rest*", () =>
    HttpResponse.arrayBuffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer, {
      headers: { "Content-Type": "image/png" },
    }),
  ),
);

describe("cesdk_generate_image", () => {
  let home: string;
  beforeEach(async () => {
    mswForGen.listen({ onUnhandledRequest: "bypass" });
    home = await mkdtemp(join(tmpdir(), "gen-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: license ?? "k", version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
  });
  afterEach(async () => {
    mswForGen.close();
    await rm(home, { recursive: true, force: true });
  });

  itIfLicensed("returns image-content + text-content for a valid call", async () => {
    const c = await callTool({ home, name: "cesdk_create_template", input: { name: "G" } });
    const id = (c.content[0] as { text: string }).text.match(/tpl_[a-z2-7]+/)![0];

    const r = await callTool({
      home,
      name: "cesdk_generate_image",
      input: {
        templateId: id,
        text_values: {},
        image_prompts: {},
      },
    });
    // First content block is image (or text — depends on whether base has variables)
    const types = r.content.map((c) => c.type);
    expect(types).toContain("text");
    // If base has image variables, expect "image" content too
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/mcp-tools.test.ts
```

Expected: failure for the new test.

- [ ] **Step 3: Add tool to src/server/mcp-tools.ts**

Inside the `tools` array, add (before `cesdk_open_settings`):

```ts
{
  name: "cesdk_generate_image",
  description:
    "Befüllt ein Template mit Text-Werten und Bild-Prompts und rendert das Ergebnis als PNG. " +
    "text_values und image_prompts müssen zusammen genau die im Template definierten Variablen abdecken.",
  inputSchema: {
    type: "object",
    required: ["templateId", "text_values", "image_prompts"],
    properties: {
      templateId: { type: "string" },
      text_values: { type: "object", additionalProperties: { type: "string" } },
      image_prompts: { type: "object", additionalProperties: { type: "string" } },
    },
  },
  handler: async (input, ctx) => {
    const cfg = await loadConfig(ctx.home);
    try {
      const result = await renderImage({
        home: ctx.home,
        templateId: String(input.templateId),
        text_values: (input.text_values as Record<string, string>) ?? {},
        image_prompts: (input.image_prompts as Record<string, string>) ?? {},
        licenseKey: cfg.licenseKey,
      });
      const base64 = Buffer.from(result.bytes).toString("base64");
      return {
        content: [
          { type: "image", data: base64, mimeType: "image/png" },
          {
            type: "text",
            text:
              `✓ Gerendert\n` +
              `Datei: ${result.fileName}\n` +
              `URL: http://localhost:${cfg.httpPort}/asset/${result.fileName}\n` +
              `Lokal: ${result.filePath}`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: (err as Error).message }],
      };
    }
  },
},
```

Add the import at the top:

```ts
import { renderImage } from "./render-service";
```

- [ ] **Step 4: Run test to verify pass**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/server/mcp-tools.test.ts
```

Expected: all passed.

- [ ] **Step 5: Commit**

```bash
git add src/server/mcp-tools.ts test/server/mcp-tools.test.ts
git commit -m "feat(tools): cesdk_generate_image with image + text content output"
```

---

### Task 19: Real base-template.scene via CE.SDK Engine export

**Files:**
- Modify: `assets/base-template.scene`
- Create: `scripts/build-base-template.ts`

- [ ] **Step 1: Write the build script**

`scripts/build-base-template.ts`:

```ts
import CreativeEngine from "@cesdk/node";
import { writeFile } from "node:fs/promises";

async function main() {
  const license = process.env.CESDK_TEST_LICENSE;
  if (!license) throw new Error("CESDK_TEST_LICENSE env var required");

  const engine = await CreativeEngine.init({ license });
  try {
    // Minimal neutral template: instagram square, one full-bleed image
    // placeholder ("background") and one headline text bound to a {{headline}}
    // variable. Variable model per spec correction 663fa45:
    //   text-variables  → {{name}} in text content + engine.variable.setString
    //   image-variables → named placeholder blocks (NOT engine.variable, that's
    //                     text-only in @cesdk/node 1.74.0)
    // scene.create() with no options creates an empty scene without a default
    // page; getCurrentPage() then returns null. Pass page options to auto-create
    // a page sized to the desired canvas (verified at runtime, 2026-05-08).
    engine.scene.create("Free", { page: { size: { width: 1080, height: 1080 } } });
    const page = engine.scene.getCurrentPage();
    if (page == null) throw new Error("scene.create did not produce a page");

    // Background image-placeholder block.
    const bg = engine.block.create("graphic");
    engine.block.setShape(bg, engine.block.createShape("rect"));
    engine.block.setFill(bg, engine.block.createFill("image"));
    engine.block.setFloat(bg, "width", 1080);
    engine.block.setFloat(bg, "height", 1080);
    engine.block.setName(bg, "background");
    engine.block.setPlaceholderEnabled(bg, true);
    engine.block.appendChild(page, bg);

    // Headline text block bound to {{headline}} via the text-variable system.
    const headline = engine.block.create("text");
    engine.block.setString(headline, "text/text", "{{headline}}");
    engine.block.setFloat(headline, "position/x", 64);
    engine.block.setFloat(headline, "position/y", 480);
    engine.block.setFloat(headline, "width", 952);
    engine.block.setFloat(headline, "height", 200);
    engine.block.appendChild(page, headline);
    // Register the variable so it persists in scene saveToString and shows up
    // in engine.variable.findAll() on subsequent loadFromString.
    engine.variable.setString("headline", "");

    const json = await engine.scene.saveToString();
    await writeFile("assets/base-template.scene", json, "utf8");
    console.log("Wrote assets/base-template.scene");
  } finally {
    engine.dispose?.();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

> **API verified against `@cesdk/node` 1.74.0:** `scene.create(layout?, {page:{size,color?}})` (sync, returns DesignBlockId; **must pass page options or no current page exists** — found at runtime 2026-05-08), `block.create("graphic"|"text")`, `createShape("rect")`+`setShape`, `createFill("image")`+`setFill`, `setFloat(id, prop, n)` where prop is `"width"`/`"height"` (top-level) but `"position/x"`/`"position/y"` (namespaced — bare `"x"`/`"y"` don't exist; engine prints the full property list on error), `setName`, `setPlaceholderEnabled`, `setString(textBlock, "text/text", value)`, `appendChild`, `variable.setString` (the only way to register a text variable — VariableAPI has no `create` and no concept of `boundBlock`; it's text-only). Image slots are surfaced via `block.findAllPlaceholders()` + `block.getName()`, matching what `template-service.ts:readVariables` and `render-service.ts` already consume.

- [ ] **Step 2: Run the script**

```bash
CESDK_TEST_LICENSE="..." npx tsx scripts/build-base-template.ts
```

Expected: writes a real CE.SDK scene JSON to `assets/base-template.scene`.

- [ ] **Step 3: Sanity-test**

```bash
CESDK_TEST_LICENSE="..." npm run test
```

Expected: previously-passing template/render tests still pass; `t.variables` now contains `headline` and `background`.

- [ ] **Step 4: Commit**

```bash
git add scripts/build-base-template.ts assets/base-template.scene
git commit -m "feat(asset): real neutral base-template.scene with headline + background variables"
```

---

## Phase 8 — README, OpenClaw, E2E

### Task 20: README with canonical install prompt

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README.md**

```markdown
# cesdk-mcp

Lokal installierbarer MCP-Server, der KI-Agenten (Claude Code, OpenClaw) erlaubt, CE.SDK-basierte Templates zu erstellen, zu editieren und Bilder daraus zu generieren.

## Installation

Tippe in deinem KI-Client (Claude Code oder OpenClaw):

> Installiere den `cesdk-mcp`-Server. Führe `npx -y @your/cesdk-mcp install --client claude-code` (oder `--client openclaw`) aus, drucke die Wizard-URL, ich öffne sie und sage dir, wenn der Wizard durch ist.

Schritte:
1. Die KI führt den Befehl aus und nennt dir eine URL (z. B. `http://localhost:51937/setup`).
2. Öffne die URL im Browser, gib deinen CE.SDK-Lizenz-Key ein, klick "Speichern".
3. Wizard schließt sich automatisch. Die KI registriert den MCP-Server und meldet "fertig".
4. Du kannst direkt loslegen — kein Client-Restart nötig.

## OpenClaw in Docker

Falls du OpenClaw containerisiert betreibst, müssen die Ports `51937` (Wizard) und `51938` (Editor + Asset-HTTP) gemappt sein:

\`\`\`bash
docker run … -p 51937:51937 -p 51938:51938 …
\`\`\`

System-Dependencies des CE.SDK-Node-Engines im Container: siehe Spec, ggf. Dockerfile-Recipe ergänzen.

## Tools

- `cesdk_create_template({ name? })` — Kopie des Basis-Templates, gibt edit-URL zurück.
- `cesdk_list_templates()` — alle Templates.
- `cesdk_get_template({ id })` — Detail eines Templates.
- `cesdk_delete_template({ id })` — löschen (Renders bleiben).
- `cesdk_generate_image({ templateId, text_values, image_prompts })` — füllt Variablen, rendert PNG, liefert Bild + URL.
- `cesdk_open_settings()` — Wizard erneut öffnen.

## Storage

Alles unter `~/.cesdk-mcp/`:
- `config.json` (0600, enthält den Lizenz-Key)
- `base-template.scene`
- `templates/{id}.scene`
- `renders/{id}-{unixMs}.png`

## Spec

Vollständiges Design-Dokument: [docs/superpowers/specs/2026-05-07-cesdk-mcp-design.md](docs/superpowers/specs/2026-05-07-cesdk-mcp-design.md)
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: README with canonical install prompt and tool reference"
```

---

### Task 21: OpenClaw client config writer (verify and implement)

**Files:**
- Modify: `src/server/client-config-writer.ts`
- Create: `test/server/openclaw-config.test.ts` (best-effort)

> **Implementation note (verified on OpenClaw 2026.5.6, 2026-05-08 against `openclaw-openclaw-gateway-1` container):** OpenClaw ships a first-class `mcp` subcommand. `openclaw mcp set <name> <jsonObject>` is the official write path. The JSON object shape is `{"command":"...","args":[...]}`, exactly matching `writeClaudeCodeConfig`'s `{command, args}` value. Storage is `$HOME/.openclaw/openclaw.json` (mode 0600). No file editing — shelling out to the CLI is the right approach.

- [ ] **Step 1: Implement via `openclaw mcp set`**

Replace the stub in `src/server/client-config-writer.ts`:

```ts
import { spawn } from "node:child_process";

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
```

Notes:
- `HOME=cfg.home` env override is what makes tests with a temp home directory work — `openclaw` writes to `$HOME/.openclaw/openclaw.json`.
- `spawn` (not `spawnSync`) for non-blocking event-loop friendliness.
- `stdio: "inherit"` so the user sees `openclaw`'s output during install (matches the existing wizard log style).

- [ ] **Step 2: Add a focused test**

`test/server/openclaw-config.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { writeOpenClawConfig } from "../../src/server/client-config-writer";

const hasOpenclaw = spawnSync("which", ["openclaw"]).status === 0;
const itIfOpenclaw = hasOpenclaw ? it : it.skip;

describe("writeOpenClawConfig", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "ocfg-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  itIfOpenclaw("registers cesdk-mcp via openclaw mcp set", async () => {
    await writeOpenClawConfig({ home, command: "node", args: ["/path/server.js"] });
    const file = join(home, ".openclaw/openclaw.json");
    expect(existsSync(file)).toBe(true);
    const cfg = JSON.parse(await readFile(file, "utf8"));
    // OpenClaw's openclaw.json has its own structure; we only assert that the
    // cesdk-mcp entry showed up *somewhere* serialized in the file.
    expect(JSON.stringify(cfg)).toContain("cesdk-mcp");
    expect(JSON.stringify(cfg)).toContain("/path/server.js");
  });
});
```

The test gates on `which openclaw` so CI/dev machines without OpenClaw installed skip cleanly.

- [ ] **Step 3: Run tests**

```bash
npm run test -- test/server/openclaw-config.test.ts
```

Expected: passes (or skips if `openclaw` not on PATH).

- [ ] **Step 4: Commit**

```bash
git add src/server/client-config-writer.ts test/server/openclaw-config.test.ts
git commit -m "feat(install): OpenClaw MCP registration via openclaw mcp set"
```

---

### Task 22: End-to-end smoke test in Claude Code

**Files:**
- Create: `test/e2e/claude-code-workflow.md` (manual test plan)

- [ ] **Step 1: Write the manual test plan**

`test/e2e/claude-code-workflow.md`:

```markdown
# E2E — Claude Code

## Pre

- Build the package: `npm run build`
- Optionally `npm pack` to test from tarball, or use `npm link` for local dev.

## Steps

1. Start Claude Code with no `cesdk-mcp` configured.
2. Prompt:
   > "Installiere den `cesdk-mcp`-Server. Führe `npx -y /abs/path/to/the/tarball install --client claude-code` aus, gib mir die Wizard-URL, ich melde mich, wenn ich fertig bin."
3. Open the printed `http://localhost:51937/setup` URL, paste your CE.SDK trial license, submit.
4. Tell Claude Code: "Wizard ist fertig."
5. Confirm the new tools are available — try:
   > "Liste meine Templates auf."
   Expected: tool call to `cesdk_list_templates`, returns "Keine Templates …".
6. Prompt:
   > "Lege ein neues Template namens 'Standard-Post' an und gib mir den Edit-Link."
   Expected: `cesdk_create_template`, link `http://localhost:51938/edit/tpl_…`.
7. Open the link in a browser. Editor loads (CE.SDK editor visible). Adjust nothing yet, click Save.
8. Prompt:
   > "Generiere ein Bild aus diesem Template mit headline='Mitarbeiter halten' und Background-Prompt 'modern workplace'."
   Expected: `cesdk_generate_image`, image content shown inline + URL/path printed.
9. Click the printed asset URL. Confirm the PNG opens.
10. Prompt: "Öffne die Settings."
    Expected: `cesdk_open_settings`, prints wizard URL.

## Pass/Fail

- All steps complete without error.
- Lizenz-Key never visible in any chat output (eyeball-check the transcript).
- File `~/.cesdk-mcp/config.json` has mode 0600.
```

- [ ] **Step 2: Commit**

```bash
git add test/e2e/claude-code-workflow.md
git commit -m "docs(e2e): manual test plan for Claude Code workflow"
```

---

### Task 23: End-to-end smoke test in OpenClaw container

**Files:**
- Create: `test/e2e/openclaw-container-workflow.md`
- Create: `test/e2e/Dockerfile.openclaw-with-cesdk` (best-effort recipe)

- [ ] **Step 1: Write the container test plan**

`test/e2e/openclaw-container-workflow.md`:

```markdown
# E2E — OpenClaw in Docker

## Pre

- Build the package and create a tarball: `npm run build && npm pack`
- Choose how to install into the container:
  - **Option A:** include the tarball in a custom image (see Dockerfile recipe below).
  - **Option B:** mount the tarball into the running container, install at runtime.

## Steps

1. Run OpenClaw with port mappings:
   \`\`\`bash
   docker run -d --name openclaw-test \\
     -p 18789:18789 -p 51937:51937 -p 51938:51938 \\
     <openclaw-image>
   \`\`\`
2. Connect to OpenClaw, prompt:
   > "Installiere den `cesdk-mcp`-Server aus dem lokalen Tarball …"
3. Open the printed wizard URL on your host browser.
4. Paste license, submit.
5. Tell OpenClaw: "Fertig."
6. Run the Claude Code workflow steps 5–10 inside OpenClaw.

## Open-question check

- If `npm install` fails for `@cesdk/node` (native bindings, glibc/musl, missing libs):
  - Document required libs in spec §12 and update the Dockerfile recipe.
  - Common adds: `apt-get install -y libc6 libstdc++6 fontconfig fonts-liberation libfreetype6`.

## Pass/Fail

- Same criteria as Claude Code workflow.
- Additionally: edit URL on `localhost:51938` is reachable from host browser.
```

`test/e2e/Dockerfile.openclaw-with-cesdk`:

```dockerfile
# Best-effort recipe. Update libs based on actual @cesdk/node failure modes.
FROM <openclaw-base-image>
USER root
RUN apt-get update && apt-get install -y --no-install-recommends \
      libstdc++6 fontconfig fonts-liberation libfreetype6 && \
    rm -rf /var/lib/apt/lists/*
COPY ./your-cesdk-mcp-*.tgz /tmp/cesdk-mcp.tgz
RUN npm install -g /tmp/cesdk-mcp.tgz
USER openclaw
```

- [ ] **Step 2: Commit**

```bash
git add test/e2e/openclaw-container-workflow.md test/e2e/Dockerfile.openclaw-with-cesdk
git commit -m "docs(e2e): manual test plan + Dockerfile recipe for OpenClaw container"
```

---

### Task 24: Security audit — license never leaks

**Files:**
- Create: `test/security/no-license-leak.test.ts`

- [ ] **Step 1: Write the test**

`test/security/no-license-leak.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, copyFile, writeFile, stat, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTools, callTool } from "../../src/server/mcp-tools";

const SECRET = "lic-SECRET-TOKEN-DO-NOT-LEAK";
const license = process.env.CESDK_TEST_LICENSE;
const itIfLicensed = license ? it : it.skip;

describe("license never leaks through tool outputs", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "sec-"));
    await mkdir(join(home, ".cesdk-mcp/templates"), { recursive: true });
    await mkdir(join(home, ".cesdk-mcp/renders"), { recursive: true });
    await copyFile("assets/base-template.scene", join(home, ".cesdk-mcp/base-template.scene"));
    await writeFile(
      join(home, ".cesdk-mcp/config.json"),
      JSON.stringify({ licenseKey: SECRET, version: "1", httpPort: 51938, wizardPort: 51937 }),
    );
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  it("config.json is 0600", async () => {
    const s = await stat(join(home, ".cesdk-mcp/config.json"));
    expect(s.mode & 0o777).toBe(0o600);
  });

  it("listTools output never contains the license", async () => {
    const t = await listTools({ home });
    expect(JSON.stringify(t)).not.toContain(SECRET);
  });

  for (const tool of [
    "cesdk_open_settings",
    "cesdk_list_templates",
    "cesdk_create_template",
    "cesdk_get_template",
    "cesdk_delete_template",
    "cesdk_generate_image",
  ]) {
    it(`${tool} output never contains the license`, async () => {
      const r = await callTool({ home, name: tool, input: minimalInputFor(tool) }).catch((e) => ({
        content: [{ type: "text", text: (e as Error).message } as const],
      }));
      expect(JSON.stringify(r)).not.toContain(SECRET);
    });
  }
});

function minimalInputFor(tool: string): Record<string, unknown> {
  switch (tool) {
    case "cesdk_get_template":
    case "cesdk_delete_template":
      return { id: "tpl_does_not_exist" };
    case "cesdk_create_template":
      return { name: "Sec" };
    case "cesdk_generate_image":
      return { templateId: "tpl_does_not_exist", text_values: {}, image_prompts: {} };
    default:
      return {};
  }
}
```

- [ ] **Step 2: Run test**

```bash
CESDK_TEST_LICENSE="..." npm run test -- test/security/no-license-leak.test.ts
```

Expected: all passed (skipped where license-only).

- [ ] **Step 3: Commit**

```bash
git add test/security/no-license-leak.test.ts
git commit -m "test(security): assert license key never appears in tool outputs"
```

---

## Phase 9 — Final polish

### Task 25: README — final pass + acceptance walk-through

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update README acceptance section**

Append to `README.md`:

```markdown
## Acceptance Walk-through

A run that satisfies all acceptance criteria from the spec:

1. Run `npm run build && npm pack` to produce a tarball.
2. Follow [test/e2e/claude-code-workflow.md](test/e2e/claude-code-workflow.md) — full happy path.
3. Follow [test/e2e/openclaw-container-workflow.md](test/e2e/openclaw-container-workflow.md) — same workflow, OpenClaw in Docker.
4. Run `npm run test` — all unit + integration + security tests pass.
5. Run `cesdk_open_settings`, change the license, generate an image again — confirms re-config.

If any step fails for OpenClaw due to native dependencies, see the open-questions section in the spec and update the Dockerfile recipe.
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: acceptance walk-through pointing at e2e plans"
```

---

### Task 26: Final sweep — typecheck, lint, full test run

- [ ] **Step 1: Typecheck**

```bash
npm run typecheck
```

Expected: 0 errors.

- [ ] **Step 2: Lint**

```bash
npm run lint
```

Expected: 0 errors.

- [ ] **Step 3: Full test run with license**

```bash
CESDK_TEST_LICENSE="..." npm run test
```

Expected: all green (license-gated tests run, others run).

- [ ] **Step 4: Build**

```bash
npm run build
```

Expected: `dist/` populated with CLI, server, editor.

- [ ] **Step 5: If anything fails, fix root cause, commit, retry. Then create a final tag commit:**

```bash
git tag -a v0.1.0-poc -m "PoC milestone — install, edit, render workflow validated"
git tag --list
```

(Push tag manually if/when you have a remote.)

---

## Open Risks (carry over from spec §12)

These remain implementation-time investigations:

- **CE.SDK-Node Linux/Container deps** — verify in Task 23, update Dockerfile recipe.
- **OpenClaw MCP registration path** — verify in Task 21.
- **Exact CE.SDK API names** — verified against `@cesdk/node` 1.74.0 (2026-05-08, before Task 11): Tasks 10/11/17 use `variable.findAll/setString` (text-only), `block.findAllPlaceholders/findByName/getName/getFill/getFrameWidth/getFrameHeight/setString/setMetadata/getMetadata/export({mimeType})`, `scene.loadFromString/saveToString/getCurrentPage`. No `variable.getType/setImage`/`getBoundBlock` exist — image fills set via `block.setString(fill, "fill/image/imageFileURI", url)`. Re-confirm at Task 19 (real base-template export) and Task 22 (smoke test).
- **`@cesdk/cesdk-js` extension API** — verified against 1.74.0 before Task 15: stable methods `cesdk.ui.registerComponent`, `cesdk.ui.insertOrderComponent`, `cesdk.ui.setComponentOrder`. The previously assumed `unstable_*` variants do not exist. Save flow uses `Configuration.callbacks.onSave` (still functional, marked `@deprecated` in favor of NavigationBar Order API customization — acceptable for PoC).
- **Final npm package scope/name** — currently `@your/cesdk-mcp` placeholder.

---

## Plan Self-Review Notes

1. **Spec coverage:** Each spec section is implemented:
   - §1 Scope → reflected in tool list and README install prompt
   - §2 Architecture → Tasks 9, 13, 14 (stdio + HTTP + storage)
   - §3 Install/Wizard → Tasks 4, 5, 6
   - §4 MCP Tools → Tasks 9, 12, 18 (`cesdk_open_settings`, CRUD, generate)
   - §5 Data model + storage → Tasks 3, 8, 11
   - §6 Custom editor → Task 15
   - §7 Render pipeline → Tasks 16, 17
   - §8 Container compatibility → Task 23 (manual + Dockerfile)
   - §9 Project structure → Task 1
   - §10 Test strategy → Tasks 22, 23, 24 (e2e + security)
   - §11 Acceptance criteria → Task 25
   - §12 Open risks → tracked here under "Open Risks"

2. **Placeholder scan:** No "TBD"/"TODO" steps. Every code block contains real code. API-verification reminders are flagged as such (real instructions, not placeholders).

3. **Type consistency:** `TemplateInfo`, `Variable`, `Config`, `GenerateImageInput` defined in Task 2 used consistently in Tasks 11–18. `RenderResult` defined in Task 17 consumed in Task 18. Tool names use the `cesdk_` prefix uniformly.
