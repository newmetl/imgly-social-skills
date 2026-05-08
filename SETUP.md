# SETUP — for AI agents

This file is the AI-targeted install procedure for `cesdk-mcp`. It assumes you are an AI agent (Claude Code or OpenClaw) and that this repository has already been cloned and your shell's working directory is the repository root.

Follow the steps below strictly. Do not improvise. Do not enter plan mode. Do not split the chained command in step 3. Do not ask the user clarifying questions before running. If a step fails, follow the **On failure** section at the bottom.

## Prerequisites

- **Node.js 20 or later.** If `node --version` reports anything older or fails, stop and tell the user to install Node 20+.
- The user has a CE.SDK license key. They paste it into the wizard during step 4. Trial keys work.

## Step 1 — Verify you are at the repo root

`./package.json` must exist and its `bin` field must contain a `cesdk-mcp` entry. If not, stop and ask the user where the repo is — do not search.

## Step 2 — Pick your client value

- If you are Claude Code (Terminal or Desktop), `<CLIENT>` is `claude-code`.
- If you are OpenClaw, `<CLIENT>` is `openclaw`.

You will substitute this into the next step.

## Step 3 — Build and run the installer in one command

Run this single chained shell command exactly. Do not break it into multiple tool calls.

```bash
npm install && npm run build && node dist/cli/install.js --client <CLIENT>
```

- `npm install` may take 30–90 seconds because of native CE.SDK bindings — wait it out, do not interrupt, do not retry.
- After the build, the install CLI prints `Setup wizard is running at:` followed by an indented URL like `http://localhost:51937/setup`, and (on a graphical desktop) attempts to open the user's browser automatically.
- The command then **blocks** until the user submits the wizard. Do not start any new tool call. Do not write any chat message except the one in step 4.

## Step 4 — Surface the wizard URL to the user

As soon as the URL appears in the CLI output, send the user **one** chat message containing the URL as a clickable markdown link. Example:

> Open the wizard: [http://localhost:51937/setup](http://localhost:51937/setup) — paste your CE.SDK license key and click **Save**.

Then continue waiting for the original command to exit. Do not message again until it does.

## Step 5 — Confirm registration

The command exits with these final lines:

```
✓ Wizard complete — registering MCP entry …
✓ Registered for <CLIENT>. You can use the tools now.
```

When you see the second line, reply once:

> Done. These tools are now available: `cesdk_create_template`, `cesdk_list_templates`, `cesdk_get_template`, `cesdk_delete_template`, `cesdk_generate_image`, `cesdk_open_settings`. No client restart needed.

## OpenClaw in Docker

If you are OpenClaw running inside a container, the wizard binds to `127.0.0.1:51937` **inside** the container. The user's host browser can only reach it if the container was started with `-p 51937:51937 -p 51938:51938`. Auto-open is always skipped in containers; the user must open the URL on their host browser. If the user reports they cannot reach the URL, the most likely cause is missing port mappings — surface this and stop.

A working Dockerfile recipe for the CE.SDK Node engine on slim base images is at `test/e2e/Dockerfile.openclaw-with-cesdk`.

## On failure

If any command exits non-zero or produces an error:

1. Print the full error output verbatim in your next chat message.
2. Stop.
3. Do not retry, do not edit `package.json`, do not delete `node_modules`, do not try alternative approaches.
4. Wait for the user's instruction.
