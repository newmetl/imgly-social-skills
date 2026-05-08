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
   > "Installiere den `cesdk-mcp`-Server aus dem lokalen Tarball …"
3. Open the printed wizard URL on your host browser.
4. Paste license, submit.
5. Tell OpenClaw: "Fertig."
6. Run the Claude Code workflow steps 5–10 inside OpenClaw.

## Open-question check

- If `npm install` fails for `@cesdk/node` (native bindings, glibc/musl, missing libs):
  - Document required libs in spec §12 and update the Dockerfile recipe.
  - Common adds: `apt-get install -y libc6 libstdc++6 fontconfig fonts-liberation libfreetype6`.

## Pass/Fail

- Same criteria as Claude Code workflow.
- Additionally: edit URL on `localhost:51938` is reachable from host browser.
