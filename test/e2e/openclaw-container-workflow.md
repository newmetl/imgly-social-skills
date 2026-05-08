# E2E — OpenClaw in Docker

## Pre

- Build the package and create a tarball: `npm run build && npm pack`
- Choose how to install into the container:
  - **Option A:** include the tarball in a custom image (see Dockerfile recipe below).
  - **Option B:** mount the tarball into the running container, install at runtime.

## Steps

1. Run OpenClaw with port mappings:
   ```bash
   docker run -d --name openclaw-test \
     -p 18789:18789 -p 51937:51937 -p 51938:51938 \
     <openclaw-image>
   ```
2. Connect to OpenClaw, prompt:
   > "Install the `cesdk-mcp` MCP server. Run `npx -y /abs/path/to/the/tarball install --client openclaw`. The command prints a wizard URL and blocks until I finish the browser wizard — just wait for it to exit, then confirm the new tools are registered. Don't ask me anything until the command returns."
3. Auto-open is skipped inside the container; copy the printed `http://localhost:51937/setup` URL into your host browser.
4. Paste license, submit. The CLI inside the container exits on its own once the wizard is saved.
5. Run the Claude Code workflow steps 4–9 inside OpenClaw.

## Open-question check

- If `npm install` fails for `@cesdk/node` (native bindings, glibc/musl, missing libs):
  - Document required libs in spec §12 and update the Dockerfile recipe.
  - Common adds: `apt-get install -y libc6 libstdc++6 fontconfig fonts-liberation libfreetype6`.

## Pass/Fail

- Same criteria as Claude Code workflow.
- Additionally: edit URL on `localhost:51938` is reachable from host browser.
