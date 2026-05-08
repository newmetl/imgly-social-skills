# E2E — Claude Code

## Pre

- Build the package: `npm run build`
- Optionally `npm pack` to test from tarball, or use `npm link` for local dev.

## Steps

1. Start Claude Code with no `cesdk-mcp` configured.
2. Prompt:
   > "Install the `cesdk-mcp` MCP server. Run `npx -y /abs/path/to/the/tarball install --client claude-code`. The command prints a wizard URL and blocks until I finish the browser wizard — just wait for it to exit, then confirm the new tools are registered. Don't ask me anything until the command returns."
3. Your browser should open the wizard automatically. If it doesn't (headless / SSH / unusual env), click the printed `http://localhost:51937/setup` URL. Paste your CE.SDK trial license, submit.
4. Confirm the new tools are available — try:
   > "List my templates."

   Expected: tool call to `cesdk_list_templates`, returns "No templates …".
5. Prompt:
   > "Create a new template named 'Standard Post' and give me the edit link."

   Expected: `cesdk_create_template`, link `http://localhost:51938/edit/tpl_…`.
6. Open the link in a browser. Editor loads (CE.SDK editor visible). Adjust nothing yet, click Save.
7. Prompt:
   > "Generate an image from this template with headline='Hiring employees' and background prompt 'modern workplace'."

   Expected: `cesdk_generate_image`, image content shown inline + URL/path printed.
8. Click the printed asset URL. Confirm the PNG opens.
9. Prompt: "Open the settings."

   Expected: `cesdk_open_settings`, prints wizard URL.

## Pass/Fail

- All steps complete without error.
- License key never visible in any chat output (eyeball-check the transcript).
- File `~/.cesdk-mcp/config.json` has mode 0600.
