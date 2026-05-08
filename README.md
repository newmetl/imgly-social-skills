# cesdk-mcp

Locally installable MCP server that lets AI agents (Claude Code, OpenClaw) create, edit, and render image content from CE.SDK-based templates.

## Installation

In your AI client (Claude Code or OpenClaw), prompt:

> Install the `cesdk-mcp` server. Run `npx -y @your/cesdk-mcp install --client claude-code` (or `--client openclaw`), print the wizard URL, I'll open it and tell you when the wizard is done.

Steps:
1. The AI runs the command and gives you a URL (e.g. `http://localhost:51937/setup`).
2. Open the URL in your browser, enter your CE.SDK license key, click "Save".
3. The wizard closes automatically. The AI registers the MCP server and reports "done".
4. You can start using the tools right away — no client restart required.

## OpenClaw in Docker

If you run OpenClaw in a container, ports `51937` (wizard) and `51938` (editor + asset HTTP) must be mapped:

```bash
docker run … -p 51937:51937 -p 51938:51938 …
```

System dependencies of the CE.SDK Node engine inside the container: see the spec, extend the Dockerfile recipe as needed.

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
