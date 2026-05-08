# E2E — Claude Code

## Pre

- Build the package: `npm run build`
- Optionally `npm pack` to test from tarball, or use `npm link` for local dev.

## Steps

1. Start Claude Code with no `cesdk-mcp` configured.
2. Prompt:
   > "Install the `cesdk-mcp` server. Run `npx -y /abs/path/to/the/tarball install --client claude-code`, give me the wizard URL, I'll let you know when I'm done."
3. Open the printed `http://localhost:51937/setup` URL, paste your CE.SDK trial license, submit.
4. Tell Claude Code: "Wizard is done."
5. Confirm the new tools are available — try:
   > "List my templates."

   Expected: tool call to `cesdk_list_templates`, returns "No templates …".
6. Prompt:
   > "Create a new template named 'Standard Post' and give me the edit link."

   Expected: `cesdk_create_template`, link `http://localhost:51938/edit/tpl_…`.
7. Open the link in a browser. Editor loads (CE.SDK editor visible). Adjust nothing yet, click Save.
8. Prompt:
   > "Generate an image from this template with headline='Hiring employees' and background prompt 'modern workplace'."

   Expected: `cesdk_generate_image`, image content shown inline + URL/path printed.
9. Click the printed asset URL. Confirm the PNG opens.
10. Prompt: "Open the settings."

    Expected: `cesdk_open_settings`, prints wizard URL.

## Pass/Fail

- All steps complete without error.
- License key never visible in any chat output (eyeball-check the transcript).
- File `~/.cesdk-mcp/config.json` has mode 0600.
