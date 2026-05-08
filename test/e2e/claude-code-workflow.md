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
