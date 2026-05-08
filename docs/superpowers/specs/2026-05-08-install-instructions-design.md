# Install Instructions Redesign — Design

Status: design approved 2026-05-08, awaiting implementation plan.

## 1. Why

The current README install flow has three issues that hurt both the user experience and the AI's ability to execute it reliably:

1. **Mixed protocol semantics.** The canonical prompt says "print the wizard URL, I'll open it and tell you when the wizard is done." The install CLI itself blocks until the wizard is submitted (`await waitForCompletion` in `src/cli/install.ts:25`); the AI does not need a user-side handoff. The prompt suggests a two-step protocol that does not exist, which is a likely cause of the AI getting tangled.
2. **Inline `--client` alternation.** "(or `--client openclaw`)" forces the user — or the AI — to substitute mentally. Substitution mistakes show up as raw `<client>` strings or wrong client picks.
3. **No coverage for Claude Code Desktop.** Per Anthropic's docs, Claude Code Desktop "runs the same engine as the CLI" and "shares configuration (CLAUDE.md files, MCP servers, hooks, skills, and settings)." That means a single `--client claude-code` registration covers Terminal *and* Desktop — but the README never says so, leaving Desktop users guessing.

## 2. Decisions

Captured during the brainstorm on 2026-05-08:

| Question | Decision | Rationale |
|---|---|---|
| Targets | Two: `claude-code` (covers Terminal + Desktop) and `openclaw` | Desktop and CLI share `~/.claude.json` per [Claude Code docs](https://code.claude.com/docs/en/desktop-quickstart). One writer suffices for both. |
| Prompt structure | Single unified prompt; the AI substitutes `<CLIENT>` based on its own identity | Avoids inline alternation and per-client duplicated sections; the AI reliably knows what client it is. |
| Distribution channel | npm-published package with placeholder name until finalized | E2E plans keep tarball workflow for development; users get the npm path. The README replaces today's `@your/cesdk-mcp` with the unscoped placeholder `cesdk-mcp` until the real name lands. |
| Wizard URL handover | Implicit — CLI prints URL on its own line, attempts to auto-open the browser | URL on its own line is auto-linked by every modern terminal and chat UI. Auto-open removes a click in the common case. |
| OpenClaw Docker note | Stay as a separate `## OpenClaw in Docker` section after Install | Only relevant to a subset of users; AIs not running in Docker can ignore it. |

Out of scope:

- Skill / plugin distribution. A separate brainstorm follows; that work may revise the install path again (e.g., `claude plugin install cesdk-mcp`).
- Finalizing the npm package name. Treated as a TODO in the resulting README; the design uses `cesdk-mcp` as the placeholder.
- OpenClaw skill/plugin support verification.

## 3. Concrete Deliverables

### 3.1 README — Install section (replaces lines 5–16)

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

Notes:

- The prompt is a single self-contained block. The AI's contract is: one command, no waiting on user messages, surface URL, confirm at exit.
- "Don't ask me anything until the command returns" is the explicit guard against the multi-turn anti-pattern that confused earlier prompts.
- `<TBD: img.ly trial URL>` is filled in by the project owner before publishing.

### 3.2 README — OpenClaw in Docker (replaces lines 17–25)

```markdown
## OpenClaw in Docker

If OpenClaw runs in a container, expose two ports so the wizard and editor are reachable from your host browser:

    docker run … -p 51937:51937 -p 51938:51938 …

CE.SDK's Node engine needs extra system libraries on slim base images. A working recipe is in [test/e2e/Dockerfile.openclaw-with-cesdk](test/e2e/Dockerfile.openclaw-with-cesdk).
```

Changes vs. today: concrete pointer to the actual Dockerfile (not the spec), tighter wording.

### 3.3 Install CLI — auto-open browser

Add a best-effort browser auto-open after the wizard URL is printed in `src/cli/install.ts` (or extracted to a small helper).

Behavior:

- After `log("Setup wizard is running at …")`, attempt to open the URL in the default browser:
  - macOS: `spawn("open", [url])`
  - Linux: `spawn("xdg-open", [url])` only when `process.env.DISPLAY` is set
  - Windows: `spawn("start", ["", url], { shell: true })`
- Suppress and ignore any error (missing binary, no display) — auto-open is best-effort, not load-bearing.
- Detect a likely-headless environment and adapt the surrounding output:
  - Treat as headless if **either** `/.dockerenv` exists (Linux container) **or** `process.platform === "linux"` and `process.env.DISPLAY` is unset. macOS and Windows are never treated as headless.
  - In headless mode, skip the open attempt and emit `"Open this URL on your host machine's browser."` instead of `"Opening it in your browser…"`.

CLI output, local case:

```
Setup wizard is running at:

    http://localhost:51937/setup

Opening it in your browser…
Waiting for the wizard to finish.
```

CLI output, container case:

```
Setup wizard is running at:

    http://localhost:51937/setup

Open this URL on your host machine's browser.
Waiting for the wizard to finish.
```

Why the URL is on its own line surrounded by blank lines: every modern terminal and chat UI we care about (Terminal.app, iTerm2, VS Code integrated terminal, Claude Code chat surface) auto-detects URL-shaped tokens. Putting the URL on its own line maximizes detection.

### 3.4 Files touched

| File | Change |
|---|---|
| `README.md` | Replace install section + OpenClaw section per 3.1 and 3.2 |
| `src/cli/install.ts` | Restructure log lines per 3.3; call new browser-open helper |
| `src/cli/open-browser.ts` *(new)* | Best-effort browser opener with headless detection |
| `test/cli/open-browser.test.ts` *(new)* | Unit test mocking `spawn`, asserts macOS path opens, container path does not |
| `test/cli/install.test.ts` *(if exists; else new)* | Assert the new log lines appear in the expected order |

The CLI flag interface (`--client claude-code|openclaw`) stays unchanged — only README copy and printed output change.

## 4. Acceptance Criteria

The redesigned install passes when:

1. **Claude Code Terminal:** Pasting the README prompt verbatim into a fresh Claude Code session causes the AI to run a single `npx -y cesdk-mcp install --client claude-code` invocation, surface the wizard URL, wait for the command to exit, then confirm the tools are registered. No clarifying questions to the user mid-flow.
2. **Claude Code Desktop:** Same prompt, same outcome — the registered server is visible in both Terminal and Desktop without re-registration.
3. **OpenClaw:** Pasting the same prompt causes the AI to substitute `--client openclaw` instead and complete successfully (CLI registration via `openclaw mcp set`, as today).
4. **Auto-open:** On macOS, the wizard URL opens in the default browser without user action. On a container run, the auto-open is skipped and the message instructs to open on the host browser instead.
5. **Headless / no-DISPLAY Linux:** Auto-open is skipped without error.
6. **Output shape:** The wizard URL appears on its own line, surrounded by blank lines, in the CLI output and is clickable in Terminal.app, iTerm2, and the VS Code integrated terminal.
7. **Existing E2E plans (`test/e2e/claude-code-workflow.md`, `test/e2e/openclaw-container-workflow.md`)** continue to pass unchanged in shape — they may need wording updates to mirror the new prompt and CLI output, but no protocol changes.
8. **Prompt unambiguity check:** A model encountering the README prompt for the first time recognizes `<CLIENT>` as a placeholder, not a literal string, and emits one of the two valid client values — verified by manually pasting the prompt into a fresh Claude Code session and inspecting the issued shell command.
