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

```bash
docker run … -p 51937:51937 -p 51938:51938 …
```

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

## Acceptance Walk-through

A run that satisfies all acceptance criteria from the spec:

1. Run `npm run build && npm pack` to produce a tarball.
2. Follow [test/e2e/claude-code-workflow.md](test/e2e/claude-code-workflow.md) — full happy path.
3. Follow [test/e2e/openclaw-container-workflow.md](test/e2e/openclaw-container-workflow.md) — same workflow, OpenClaw in Docker.
4. Run `npm run test` — all unit + integration + security tests pass.
5. Run `cesdk_open_settings`, change the license, generate an image again — confirms re-config.

If any step fails for OpenClaw due to native dependencies, see the open-questions section in the spec and update the Dockerfile recipe.
