# cesdk-mcp

Locally installable MCP server that lets AI agents (Claude Code, OpenClaw) create, edit, and render image content from CE.SDK-based templates.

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

## OpenClaw in Docker

If OpenClaw runs in a container, expose two ports so the wizard and editor are reachable from your host browser:

```bash
docker run … -p 51937:51937 -p 51938:51938 …
```

CE.SDK's Node engine needs extra system libraries on slim base images. A working recipe is in [test/e2e/Dockerfile.openclaw-with-cesdk](test/e2e/Dockerfile.openclaw-with-cesdk).

## Tools

- `cesdk_create_template({ name? })` — copy of the base template; returns the edit URL.
- `cesdk_list_templates()` — all templates.
- `cesdk_get_template({ id })` — details of a template.
- `cesdk_delete_template({ id })` — delete (renders are retained).
- `cesdk_generate_image({ templateId, text_values, image_prompts })` — fills variables, renders a PNG, returns image + URL.
- `cesdk_open_settings()` — re-open the wizard.

## Storage

Everything under `~/.cesdk-mcp/`:
- `config.json` (0600, contains the license key)
- `base-template.scene`
- `templates/{id}.scene`
- `renders/{id}-{unixMs}.png`

## Spec

Full design document: [docs/superpowers/specs/2026-05-07-cesdk-mcp-design.md](docs/superpowers/specs/2026-05-07-cesdk-mcp-design.md)

## Acceptance Walk-through

A run that satisfies all acceptance criteria from the spec:

1. Run `npm run build && npm pack` to produce a tarball.
2. Follow [test/e2e/claude-code-workflow.md](test/e2e/claude-code-workflow.md) — full happy path.
3. Follow [test/e2e/openclaw-container-workflow.md](test/e2e/openclaw-container-workflow.md) — same workflow, OpenClaw in Docker.
4. Run `npm run test` — all unit + integration + security tests pass.
5. Run `cesdk_open_settings`, change the license, generate an image again — confirms re-config.

If any step fails for OpenClaw due to native dependencies, see the open-questions section in the spec and update the Dockerfile recipe.
