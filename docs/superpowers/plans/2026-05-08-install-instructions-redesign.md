# Install Instructions Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite the install flow so a single canonical prompt works across Claude Code (Terminal + Desktop) and OpenClaw, with the install CLI auto-opening the wizard URL when a browser is reachable.

**Architecture:** Pure additions and copy edits — no API changes. New helper module `src/cli/open-browser.ts` with dependency-injected platform/display/container checks for testability. `src/cli/install.ts` gains a new output format and calls the helper. README and E2E plans are rewritten to match the new prompt.

**Tech Stack:** TypeScript ES2022/ESM, Node 20+, vitest 4.x, no new runtime dependencies.

**Spec:** [docs/superpowers/specs/2026-05-08-install-instructions-design.md](../specs/2026-05-08-install-instructions-design.md)

**File map:**

| Path | Status | Responsibility |
|---|---|---|
| `src/cli/open-browser.ts` | new | Best-effort browser opener; gated on platform/DISPLAY/`/.dockerenv`; pure DI for tests |
| `src/cli/install.ts` | modify | New output format, call open-browser, accept injected opener for tests |
| `test/cli/open-browser.test.ts` | new | Unit tests for each platform branch + headless gating + error swallowing |
| `test/cli/install.test.ts` | modify | Assert new output lines, inject no-op opener |
| `README.md` | modify | Replace `## Install` (lines 5–16) and `## OpenClaw in Docker` (lines 17–25) |
| `test/e2e/claude-code-workflow.md` | modify | Step 2 prompt + step 5–10 wording aligns with new flow |
| `test/e2e/openclaw-container-workflow.md` | modify | Step 2 prompt aligns with new flow |

---

## Task 1: `open-browser` helper (TDD)

**Files:**
- Create: `src/cli/open-browser.ts`
- Create: `test/cli/open-browser.test.ts`

The helper is a pure function with all environmental inputs (platform, DISPLAY, `/.dockerenv`, spawn) injected as dependencies. The default implementation reads them from `process` / `node:fs`. Tests pass fakes — no global mocks, no real spawn.

- [ ] **Step 1: Write the first failing test (macOS happy path)**

```ts
// test/cli/open-browser.test.ts
import { describe, expect, it, vi } from "vitest";
import { openBrowserBestEffort } from "../../src/cli/open-browser";

describe("openBrowserBestEffort", () => {
  it("uses `open` on macOS with a graphical environment", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "darwin",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: true, method: "open" });
    expect(spawnDetached).toHaveBeenCalledWith("open", [
      "http://localhost:51937/setup",
    ]);
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: FAIL with `Cannot find module '../../src/cli/open-browser'`.

- [ ] **Step 3: Create the minimal helper to make Step 1 pass**

```ts
// src/cli/open-browser.ts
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

  if (deps.platform === "darwin") {
    deps.spawnDetached("open", [url]);
    return { attempted: true, method: "open" };
  }

  return { attempted: false, method: "skipped" };
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: PASS (1 test passing).

- [ ] **Step 5: Add Windows test**

Append to `test/cli/open-browser.test.ts`:

```ts
  it("uses `cmd /c start` on Windows", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "win32",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: true, method: "start" });
    expect(spawnDetached).toHaveBeenCalledWith("cmd", [
      "/c",
      "start",
      "",
      "http://localhost:51937/setup",
    ]);
  });
```

- [ ] **Step 6: Run, see Windows test fail**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 1 PASS, 1 FAIL.

- [ ] **Step 7: Add Windows branch to the helper**

Insert before the final `return` in `openBrowserBestEffort`:

```ts
  if (deps.platform === "win32") {
    deps.spawnDetached("cmd", ["/c", "start", "", url]);
    return { attempted: true, method: "start" };
  }
```

- [ ] **Step 8: Run, all green**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 2 PASS.

- [ ] **Step 9: Add Linux-with-DISPLAY test**

Append:

```ts
  it("uses `xdg-open` on Linux when DISPLAY is set and not in a container", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "linux",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: true, method: "xdg-open" });
    expect(spawnDetached).toHaveBeenCalledWith("xdg-open", [
      "http://localhost:51937/setup",
    ]);
  });
```

- [ ] **Step 10: Run, see Linux test fail**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 2 PASS, 1 FAIL.

- [ ] **Step 11: Add Linux branch**

Insert before the final `return`:

```ts
  if (deps.platform === "linux" && deps.hasDisplay && !deps.isDockerContainer) {
    deps.spawnDetached("xdg-open", [url]);
    return { attempted: true, method: "xdg-open" };
  }
```

- [ ] **Step 12: Run, all green**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 3 PASS.

- [ ] **Step 13: Add headless-gating tests (Linux no DISPLAY, container, generic skip)**

Append:

```ts
  it("skips on Linux without DISPLAY", () => {
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "linux",
      hasDisplay: false,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: false, method: "skipped" });
    expect(spawnDetached).not.toHaveBeenCalled();
  });

  it("skips inside a Docker container even on macOS host platform string", () => {
    // /.dockerenv is reported true → headless regardless of platform branch
    const spawnDetached = vi.fn();
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "linux",
      hasDisplay: true,
      isDockerContainer: true,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: false, method: "skipped" });
    expect(spawnDetached).not.toHaveBeenCalled();
  });
```

- [ ] **Step 14: Run, see headless tests fail**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 3 PASS, 2 FAIL (the macOS branch currently runs even when `isDockerContainer: true`).

- [ ] **Step 15: Add headless gate at the top of the function**

Insert at the top of `openBrowserBestEffort`, immediately after the `deps` declaration:

```ts
  if (deps.isDockerContainer) {
    return { attempted: false, method: "skipped" };
  }
  if (deps.platform === "linux" && !deps.hasDisplay) {
    return { attempted: false, method: "skipped" };
  }
```

- [ ] **Step 16: Run, all green**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 5 PASS.

- [ ] **Step 17: Add error-swallowing test**

Append:

```ts
  it("swallows errors from spawnDetached", () => {
    const spawnDetached = vi.fn(() => {
      throw new Error("ENOENT");
    });
    const result = openBrowserBestEffort("http://localhost:51937/setup", {
      platform: "darwin",
      hasDisplay: true,
      isDockerContainer: false,
      spawnDetached,
    });

    expect(result).toEqual({ attempted: false, method: "skipped" });
  });
```

- [ ] **Step 18: Run, see it fail (error propagates)**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 5 PASS, 1 FAIL.

- [ ] **Step 19: Wrap the dispatching block in try/catch**

Replace the platform branches with a single try/catch wrapper:

```ts
  try {
    if (deps.platform === "darwin") {
      deps.spawnDetached("open", [url]);
      return { attempted: true, method: "open" };
    }
    if (deps.platform === "win32") {
      deps.spawnDetached("cmd", ["/c", "start", "", url]);
      return { attempted: true, method: "start" };
    }
    if (deps.platform === "linux" && deps.hasDisplay && !deps.isDockerContainer) {
      deps.spawnDetached("xdg-open", [url]);
      return { attempted: true, method: "xdg-open" };
    }
  } catch {
    return { attempted: false, method: "skipped" };
  }

  return { attempted: false, method: "skipped" };
```

- [ ] **Step 20: Run, all green**

Run: `npx vitest run test/cli/open-browser.test.ts`
Expected: 6 PASS.

- [ ] **Step 21: Run the full test suite, lint, typecheck**

```bash
npm run test
npm run lint
npm run typecheck
```

Expected: all pass; existing 35 / 48 tests still green.

- [ ] **Step 22: Commit**

```bash
git add src/cli/open-browser.ts test/cli/open-browser.test.ts
git commit -m "feat(cli): best-effort browser auto-open with headless detection"
```

---

## Task 2: Wire `open-browser` into `install.ts` and update output (TDD)

**Files:**
- Modify: `src/cli/install.ts`
- Modify: `test/cli/install.test.ts`

The install CLI gains an injectable `openBrowser` dependency (defaults to the helper from Task 1) and its log output changes to the spec's shape (URL on its own indented line surrounded by blank lines, branch on whether the open was attempted). Tests inject a no-op opener and assert the new lines.

- [ ] **Step 1: Update the existing install test to assert the new output**

In `test/cli/install.test.ts`, replace the existing test body. Note that the URL detection regex still works because the URL still appears on its own line.

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  it("prints the wizard URL in the new shape, attempts auto-open, registers the client config after wizard finishes", async () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);
    const openBrowser = vi.fn(() => ({
      attempted: true as const,
      method: "open" as const,
    }));

    const installPromise = runInstall({
      client: "claude-code",
      home,
      log,
      port: 0,
      serverCommand: "node",
      serverArgs: ["/abs/path/to/cesdk-mcp-server"],
      openBrowser,
    });

    const url = await new Promise<string>((resolve) => {
      const t = setInterval(() => {
        const m = logs.find((l) => l.includes("http://localhost:"));
        if (m) {
          clearInterval(t);
          resolve(m.match(/http:\/\/localhost:\d+/)![0]);
        }
      }, 25);
    });

    const res = await fetch(`${url}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: "lic-xyz" }),
    });
    expect(res.ok).toBe(true);

    await installPromise;

    // Output shape: header, blank, indented URL, blank, status line, waiting line
    const headerIdx = logs.findIndex((l) => l === "Setup wizard is running at:");
    expect(headerIdx).toBeGreaterThanOrEqual(0);
    expect(logs[headerIdx + 1]).toBe("");
    expect(logs[headerIdx + 2]).toMatch(/^ {4}http:\/\/localhost:\d+\/setup$/);
    expect(logs[headerIdx + 3]).toBe("");
    expect(logs[headerIdx + 4]).toBe("Opening it in your browser…");
    expect(logs[headerIdx + 5]).toBe("Waiting for the wizard to finish.");

    expect(openBrowser).toHaveBeenCalledWith(`${url}/setup`);

    const settings = JSON.parse(
      await readFile(join(home, ".claude/settings.json"), "utf8"),
    );
    expect(settings.mcpServers["cesdk-mcp"].args).toContain(
      "/abs/path/to/cesdk-mcp-server",
    );

    const cfg = JSON.parse(
      await readFile(join(home, ".cesdk-mcp/config.json"), "utf8"),
    );
    expect(cfg.licenseKey).toBe("lic-xyz");
  });

  it("emits the host-browser fallback message when auto-open is skipped", async () => {
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);
    const openBrowser = vi.fn(() => ({
      attempted: false as const,
      method: "skipped" as const,
    }));

    // claude-code (not openclaw) so the writer path uses local file IO and
    // installPromise resolves cleanly without needing a real `openclaw` binary.
    const installPromise = runInstall({
      client: "claude-code",
      home,
      log,
      port: 0,
      serverCommand: "node",
      serverArgs: ["/abs/path/to/cesdk-mcp-server"],
      openBrowser,
    });

    const url = await new Promise<string>((resolve) => {
      const t = setInterval(() => {
        const m = logs.find((l) => l.includes("http://localhost:"));
        if (m) {
          clearInterval(t);
          resolve(m.match(/http:\/\/localhost:\d+/)![0]);
        }
      }, 25);
    });

    await fetch(`${url}/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey: "lic-xyz" }),
    });

    await installPromise;

    const headerIdx = logs.findIndex((l) => l === "Setup wizard is running at:");
    expect(headerIdx).toBeGreaterThanOrEqual(0);
    expect(logs[headerIdx + 4]).toBe(
      "Open this URL on your host machine's browser.",
    );
  });
});
```

- [ ] **Step 2: Run, both tests fail**

Run: `npx vitest run test/cli/install.test.ts`
Expected: 2 FAIL — first because `openBrowser` is not yet an accepted arg, second because the new output lines don't exist.

- [ ] **Step 3: Update `InstallArgs` and rewrite the output block**

Replace `src/cli/install.ts` entirely:

```ts
import { writeClaudeCodeConfig, writeOpenClawConfig } from "../server/client-config-writer.js";
import { startWizard } from "../wizard/server.js";
import {
  openBrowserBestEffort,
  type OpenBrowserResult,
} from "./open-browser.js";

export type InstallArgs = {
  client: "claude-code" | "openclaw";
  home?: string;
  port?: number;
  log?: (msg: string) => void;
  serverCommand: string;
  serverArgs: string[];
  openBrowser?: (url: string) => OpenBrowserResult;
};

export async function runInstall(args: InstallArgs): Promise<void> {
  const log = args.log ?? ((m) => console.log(m));
  const openBrowser = args.openBrowser ?? openBrowserBestEffort;

  const { url, waitForCompletion, stop } = await startWizard({
    home: args.home,
    port: args.port ?? 51937,
  });
  const setupUrl = `${url}/setup`;

  log("Setup wizard is running at:");
  log("");
  log(`    ${setupUrl}`);
  log("");

  const open = openBrowser(setupUrl);
  log(
    open.attempted
      ? "Opening it in your browser…"
      : "Open this URL on your host machine's browser.",
  );
  log("Waiting for the wizard to finish.");

  try {
    await waitForCompletion;
  } finally {
    await stop();
  }

  log("✓ Wizard complete — registering MCP entry …");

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
  log(`✓ Registered for ${args.client}. You can use the tools now.`);
}

// CLI entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  const clientArg = process.argv.indexOf("--client");
  const rawClient = clientArg >= 0 ? process.argv[clientArg + 1] : undefined;
  const client: "claude-code" | "openclaw" =
    rawClient === "openclaw" ? "openclaw" : "claude-code";
  const here = new URL("./", import.meta.url).pathname;
  await runInstall({
    client,
    serverCommand: process.execPath,
    serverArgs: [`${here}../server/index.js`],
  });
}
```

- [ ] **Step 4: Run install tests, all green**

Run: `npx vitest run test/cli/install.test.ts`
Expected: 2 PASS.

- [ ] **Step 5: Run full suite, lint, typecheck**

```bash
npm run test
npm run lint
npm run typecheck
```

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/cli/install.ts test/cli/install.test.ts
git commit -m "feat(cli): new install output shape, hooks browser auto-open"
```

---

## Task 3: Rewrite the README `## Install` section

**Files:**
- Modify: `README.md` (replace lines 5–16, current install section)

No tests — this is markdown copy. The exact text is dictated by the spec §3.1.

- [ ] **Step 1: Read the current install section to anchor the edit**

Run: `sed -n '5,16p' README.md`
Expected: shows the current "## Installation", canonical prompt, numbered steps.

- [ ] **Step 2: Replace lines 5–16 with the new install section**

Use the Edit tool with `old_string` matching lines 5–16 verbatim and `new_string`:

```markdown
## Install

You'll need a CE.SDK license key (trial keys work — get one at <TBD: img.ly trial URL>).

In your AI client (Claude Code Terminal or Desktop, or OpenClaw), send this:

> Install the `cesdk-mcp` MCP server. Run `npx -y cesdk-mcp install --client <CLIENT>`,
> substituting `<CLIENT>` with `claude-code` if you are Claude Code, or `openclaw`
> if you are OpenClaw. The command prints a wizard URL and blocks until I finish
> the browser wizard — just wait for it to exit, then confirm the new tools are
> registered. Don't ask me anything until the command returns.

What happens:

1. The AI runs the install command and shows you a clickable wizard URL (and tries to open your browser automatically).
2. You open the URL, paste your license key, click **Save**. The wizard closes itself.
3. The command exits. The AI confirms the new tools (`cesdk_create_template`, …) are registered. No client restart needed.
```

- [ ] **Step 3: Verify the file by reading the full README**

Run: `cat README.md | head -30`
Expected: the new section is in place; downstream sections (`## OpenClaw in Docker`, `## Tools`, …) are unchanged.

---

## Task 4: Rewrite the README `## OpenClaw in Docker` section

**Files:**
- Modify: `README.md` (replace the current OpenClaw Docker section)

- [ ] **Step 1: Read the current section**

Run: `sed -n '17,25p' README.md` (line numbers will have shifted slightly after Task 3 — re-locate by header `## OpenClaw in Docker` if needed).

- [ ] **Step 2: Replace the section with the tighter version**

Use Edit with `old_string` matching the full current `## OpenClaw in Docker` block, replacing with:

```markdown
## OpenClaw in Docker

If OpenClaw runs in a container, expose two ports so the wizard and editor are reachable from your host browser:

```bash
docker run … -p 51937:51937 -p 51938:51938 …
```

CE.SDK's Node engine needs extra system libraries on slim base images. A working recipe is in [test/e2e/Dockerfile.openclaw-with-cesdk](test/e2e/Dockerfile.openclaw-with-cesdk).
```

- [ ] **Step 3: Spot-check the README renders correctly**

Run: `cat README.md`
Expected: install + Docker sections updated; tools / storage / spec / acceptance sections intact.

- [ ] **Step 4: Commit Tasks 3 + 4 together**

```bash
git add README.md
git commit -m "docs(readme): unified install prompt; tighter OpenClaw container note"
```

---

## Task 5: Update E2E plan wording to match the new prompt

**Files:**
- Modify: `test/e2e/claude-code-workflow.md`
- Modify: `test/e2e/openclaw-container-workflow.md`

The protocol is unchanged; only the prompt text the operator types into the AI changes. We also note that the install CLI now attempts to auto-open the browser.

- [ ] **Step 1: Replace step 2 in `test/e2e/claude-code-workflow.md`**

Use Edit. Old text:

```markdown
2. Prompt:
   > "Install the `cesdk-mcp` server. Run `npx -y /abs/path/to/the/tarball install --client claude-code`, give me the wizard URL, I'll let you know when I'm done."
```

New text:

```markdown
2. Prompt:
   > "Install the `cesdk-mcp` MCP server. Run `npx -y /abs/path/to/the/tarball install --client claude-code`. The command prints a wizard URL and blocks until I finish the browser wizard — just wait for it to exit, then confirm the new tools are registered. Don't ask me anything until the command returns."
```

- [ ] **Step 2: Add a note to step 3 about auto-open**

Replace step 3:

```markdown
3. Open the printed `http://localhost:51937/setup` URL, paste your CE.SDK trial license, submit.
```

with:

```markdown
3. Your browser should open the wizard automatically. If it doesn't (headless / SSH / unusual env), click the printed `http://localhost:51937/setup` URL. Paste your CE.SDK trial license, submit.
```

- [ ] **Step 3: Remove step 4 (the "tell Claude Code wizard is done" hand-off no longer applies)**

Old step 4:

```markdown
4. Tell Claude Code: "Wizard is done."
```

Delete it. Renumber subsequent steps so the file remains 1, 2, 3, 4, 5, 6, 7, 8, 9 instead of 1, 2, 3, 4, 5, 6, 7, 8, 9, 10.

- [ ] **Step 4: Replace step 2 in `test/e2e/openclaw-container-workflow.md`**

Old:

```markdown
2. Connect to OpenClaw, prompt:
   > "Install the `cesdk-mcp` server from the local tarball …"
```

New:

```markdown
2. Connect to OpenClaw, prompt:
   > "Install the `cesdk-mcp` MCP server. Run `npx -y /abs/path/to/the/tarball install --client openclaw`. The command prints a wizard URL and blocks until I finish the browser wizard — just wait for it to exit, then confirm the new tools are registered. Don't ask me anything until the command returns."
```

- [ ] **Step 5: Update step 5 (no more "Done." hand-off)**

Old:

```markdown
5. Tell OpenClaw: "Done."
```

Delete the line and renumber. The CLI inside the container will exit on its own once the wizard is submitted on the host browser.

- [ ] **Step 6: Run the full suite once more as a sanity check**

```bash
npm run test
npm run lint
npm run typecheck
```

Expected: all green.

- [ ] **Step 7: Commit Task 5**

```bash
git add test/e2e/claude-code-workflow.md test/e2e/openclaw-container-workflow.md
git commit -m "docs(e2e): align manual workflow prompts with new install flow"
```

---

## Acceptance verification (manual, after all tasks)

After all five tasks land, walk through the spec's acceptance criteria once on a real machine:

1. Fresh Claude Code Terminal session — paste the README prompt verbatim. The AI runs one shell command. The wizard URL appears clickable; on macOS, the browser opens automatically. After license entry the install completes; `cesdk_*` tools are registered. No client restart.
2. Open Claude Code Desktop — confirm the same MCP server is visible (no re-registration).
3. Repeat in OpenClaw — AI substitutes `--client openclaw`, registration succeeds.
4. Run inside the OpenClaw Docker recipe — the auto-open is skipped, the host-browser fallback message appears, and the wizard URL works from the host browser thanks to the port mapping.

If any acceptance step fails, file a follow-up — the spec's open questions section in `docs/superpowers/specs/2026-05-08-install-instructions-design.md` is the right place to record drift.

---

## Out of scope (deliberate)

- Skill / plugin distribution. Separate brainstorm follows; that work may revise the install path again.
- Finalizing the npm package name. The README placeholder is `cesdk-mcp`.
- Verifying OpenClaw skill/plugin support.
- Confirming whether `client-config-writer.ts` writes to the correct Claude Code config file (`~/.claude/settings.json` vs. `~/.claude.json`). The current behavior is preserved by this plan; correctness drift, if any, is a separate concern.
