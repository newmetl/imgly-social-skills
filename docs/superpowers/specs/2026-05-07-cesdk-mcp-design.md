# cesdk-mcp — PoC Design

**Status:** Draft
**Date:** 2026-05-07
**Author:** Wojtek Gorecki (with Claude)

A locally installable MCP server that gives AI agents (Claude Code, OpenClaw) three capabilities: create templates, edit templates via a browser editor, render images from templates. The PoC's goal is to validate the end-to-end workflow and the install flow starting from an empty AI client.

## 1. Scope

### What's in the PoC

| Area | Content |
|---|---|
| Architecture | MCP server (stdio), multi-client (Claude Code, OpenClaw) |
| Template data model | CE.SDK scene with named variables |
| Template creation by the AI | Copy of a neutral base template only — no design generation |
| Template editing | Custom CE.SDK editor (locally bundled, not via iframe) |
| Style / brand logic | Out of scope — style emerges from user edits to the template |
| Image generation | Pollinations.ai (free, no auth), server-side integrated |
| Variable types | Text + image |
| Installation | Fully automated by the AI; license entered via browser wizard |

### Deliberately out of scope (later versions)

- AI-driven design or style adaptation of templates
- Brand kit / brand consistency logic
- Style extraction from reference posts
- Direct publishing to Facebook/Instagram
- Authentication, multi-user, hosted SaaS
- Variable types beyond text + image
- Claude Desktop support (later, likely via `.dxt`)

### Success criterion

A fresh machine without the MCP server. You type the canonical install prompt into Claude Code (or OpenClaw). The AI installs the server fully automatically (except for entering the license in the wizard). You then walk through the workflow:
*create new template → edit in browser → generate image* — with both clients, no code changes to the server.

## 2. Architecture

```
                  ┌──────────────┐         ┌──────────────┐
                  │ Claude Code  │         │   OpenClaw   │
                  └──────┬───────┘         └──────┬───────┘
                         │ MCP / stdio            │ MCP / stdio
                         └────────────┬───────────┘
                                      ↓
   ┌─────────────────────────────────────────────────────────────┐
   │  cesdk-mcp · Node.js child process                          │
   │                                                             │
   │   ┌─────────────────────┐   ┌──────────────────────┐        │
   │   │ MCP Tool Handlers   │   │ HTTP Server          │        │
   │   │ - cesdk_create_…    │   │ - GET /edit/{id}     │←─Browser
   │   │ - cesdk_list_…      │   │ - GET /scene/{id}    │        │
   │   │ - cesdk_get_…       │   │ - POST /scene/{id}   │        │
   │   │ - cesdk_delete_…    │   │ - GET /asset/{name}  │        │
   │   │ - cesdk_generate_…  │   │ - GET /api/templates │        │
   │   │ - cesdk_open_…      │   │ - GET /static/…      │        │
   │   └──────────┬──────────┘   └──────────┬───────────┘        │
   │              │                         │                    │
   │              ↓                         │                    │
   │   ┌──────────────────────┐             │                    │
   │   │ Template Service     │←────────────┘                    │
   │   └──────────┬───────────┘                                  │
   │              │                                              │
   │   ┌──────────┴───────────┐  ┌──────────────────────┐        │
   │   │ Render Service       │─→│ pollinations.ai      │ HTTPS  │
   │   │ (CE.SDK Node Engine) │  └──────────────────────┘        │
   │   └──────────┬───────────┘                                  │
   │              │                                              │
   │   ┌──────────┴────────────────────────────────┐             │
   │   │ Storage:  ~/.cesdk-mcp/                   │             │
   │   │   ├── config.json (0600)                  │             │
   │   │   ├── base-template.scene                 │             │
   │   │   ├── templates/{id}.scene                │             │
   │   │   └── renders/{id}-{unixMs}.png           │             │
   │   └───────────────────────────────────────────┘             │
   └─────────────────────────────────────────────────────────────┘
```

### Key decisions

- **One process, two surfaces:** stdio toward the AI client (tool calls), HTTP localhost toward the browser (editor + assets).
- **Storage = filesystem.** No database. Templates as `.scene`, renders as PNG, all under `~/.cesdk-mcp/`.
- **CE.SDK used twice:** `@cesdk/cesdk-js` as the editor (locally bundled), `@cesdk/node` as the headless render engine.
- **Image generation = HTTP fetch** to pollinations.ai. No API keys.
- **Fixed default ports:** runtime HTTP `51938`, wizard HTTP `51937`. Configurable in `config.json`. Container users map them explicitly.

## 3. Installation and setup wizard

The end user interacts with the AI exclusively via chat. The license key must never flow through the AI context.

### Flow

1. **User → AI:** canonical install prompt from the README, e.g.
   > *"Install the `cesdk-mcp` server. Run `npx -y @your/cesdk-mcp install --client claude-code`, check the result, and let me know when I can open the wizard."*
2. **AI → shell:** `npx -y @your/cesdk-mcp install --client <claude-code|openclaw>`. The installer CLI:
   - creates `~/.cesdk-mcp/` (idempotent),
   - starts a small wizard HTTP server on port `51937`,
   - prints the URL (`http://localhost:51937/setup`) and blocks until wizard completion.
3. **AI → user:** "Open this link, fill in the wizard, I'll wait: `http://localhost:51937/setup`"
4. **User → browser:** narrow HTML form with one field (license key). Submit → POST `/save`, the wizard writes `~/.cesdk-mcp/config.json` with `chmod 0600` and exits.
5. **Installer CLI** (now unblocked): registers the MCP entry in the client (`claude mcp add` for Claude Code; OpenClaw equivalent), terminates.
6. **AI → user:** "Setup complete. You can start using it right away — no restart needed."

### Three code components, clearly bounded lifecycles

| Component | Lifecycle | Code path |
|---|---|---|
| Installer CLI | one-off invocation | `src/cli/install.ts` |
| Setup wizard | only during setup | `src/wizard/server.ts` + `src/wizard/index.html` |
| MCP server (runtime) | with the AI client's chat session | `src/server/index.ts` |

### Reconfiguration

The MCP tool `cesdk_open_settings` restarts the wizard on port `51937` and returns the URL. Same wizard implementation, no new code path.

### Security guarantees

- License key flows only via: user browser → localhost wizard → file. No CLI argument, no env variable, no API response.
- `config.json`: `chmod 0600`, user-readable only.
- In the editor, the key is provided via server-side HTML inlining (see Section 6).

## 4. MCP Tool Surface

Six tools, all with the `cesdk_` prefix.

| Tool | Input | Output (content blocks) |
|---|---|---|
| `cesdk_create_template` | `{ name?: string }` | `text` (id, name, variables, editUrl) |
| `cesdk_list_templates` | `{}` | `text` (table) |
| `cesdk_get_template` | `{ id: string }` | `text` (detail) |
| `cesdk_delete_template` | `{ id: string }` | `text` (✓/✗) |
| `cesdk_generate_image` | see below | `image` (PNG base64) **+** `text` (URL + path) |
| `cesdk_open_settings` | `{}` | `text` (wizardUrl) |

### `cesdk_generate_image` data structures

```ts
type GenerateImageInput = {
  templateId: string;
  text_values:   Record<string, string>;  // name → text
  image_prompts: Record<string, string>;  // name → pollinations prompt
};
```

Two flat string maps instead of a discriminated union — LLM-friendly, no "exactly-one-of" constraints.

**Validation:** Together both maps must cover the template completely: each text variable (from `engine.variable.findAll()`) gets exactly one entry in `text_values`; each named image placeholder (from `engine.block.findAllPlaceholders()` + `getName()`) gets exactly one entry in `image_prompts`. Server error with a precise diff on mismatch.

### Example tool call

```ts
cesdk_generate_image({
  templateId: "tpl_a4b6c7",
  text_values: {
    headline: "Retain employees — without paying more",
    subtitle: "3 levers beyond salary"
  },
  image_prompts: {
    background: "modern workplace, warm light, photographic"
  }
})
```

### Example tool output

```jsonc
{
  "content": [
    { "type": "image", "data": "<base64-png>", "mimeType": "image/png" },
    { "type": "text", "text":
      "✓ Rendered\nFile: tpl_a4b6c7-1778147901.png\nURL: http://localhost:51938/asset/tpl_a4b6c7-1778147901.png\nLocal: ~/.cesdk-mcp/renders/tpl_a4b6c7-1778147901.png"
    }
  ]
}
```

## 5. Data model and storage layout

```
~/.cesdk-mcp/
├── config.json                    # 0600 — { "licenseKey": "...", "version": "1",
│                                   #          "httpPort": 51938, "wizardPort": 51937 }
├── base-template.scene            # ships with the package, copied on first start
├── templates/
│   ├── tpl_a4b6c7.scene           # CE.SDK scene (JSON)
│   └── tpl_x9y2z1.scene
└── renders/
    ├── tpl_a4b6c7-1778147901.png  # filename = <templateId>-<unixMs>.png
    └── …
```

### Format decisions

- **Template ID:** `tpl_<6-char-base32>` via `nanoid` with a custom alphabet. Re-generate on collision.
- **Template metadata in the scene file** via the CE.SDK metadata API (`engine.block.setMetadata(pageBlock, key, value)`), keys under `cesdk-mcp/`:
  - `cesdk-mcp/name`
  - `cesdk-mcp/createdAt`
  - `cesdk-mcp/version`
- **Variables are NOT managed separately.** The single source of truth is the scene file itself, read via two CE.SDK mechanisms:
  - **Text variables** = CE.SDK variable system: `engine.variable.findAll()` (returns the list of names), `setString(name, value)`, `getString(name)`. In the scene as `{{name}}` placeholders inside text blocks.
  - **Image slots** = named image placeholder blocks: `engine.block.findAllPlaceholders()` + `engine.block.getName(blockId)`. Filled via `engine.block.setString(engine.block.getFill(block), "fill/image/imageFileURI", url)`.

  Both are read freshly from the scene on every tool call.
- **Renders are immutable.** Atomic write via `tmp` + rename. `cesdk_delete_template` leaves the renders in place (user history).

### Server-start validation

```
✓ ~/.cesdk-mcp/ exists (or create)
✓ config.json exists + parseable
✓ licenseKey not empty   → on error: server starts, all tools return
                            "License missing — please call cesdk_open_settings."
✓ base-template.scene has been copied
✓ HTTP server can bind port 51938
```

## 6. Custom editor

KISS line: `@cesdk/cesdk-js` with mostly default configuration; minimal custom extensions.

### v1 functional scope

- Display scene, zoom/pan (CE.SDK default)
- Block selection → properties (CE.SDK default)
- **Create text variables, name them, link them to text blocks** (CE.SDK variable system, no custom UI)
- **Image slots = named image placeholders.** The user marks an image block as a placeholder via the CE.SDK default UI and gives it a name — both standard CE.SDK functions, no custom UI
- **Add logos and static images** via the CE.SDK asset library / upload
- Save: CE.SDK `onSave` hook → `POST /scene/{id}`
- **One single custom extension:** a "Templates" dock entry that shows a list of all templates from `GET /api/templates`; clicking an entry → `window.location.href = "/edit/{id}"`.

### Deliberately NOT in v1

- Auto-save (explicit save reduces race conditions)
- Multi-page scenes
- Animation, video, audio
- Brand settings, theme editor
- Asset library with AI generation (lands in the editor in v2)

### Tech stack

- `@cesdk/cesdk-js` as an npm dependency
- Vite build → `dist/editor/`
- Served statically by `src/server/http-server.ts` under `/static/editor/*`
- `/edit/{id}` renders HTML server-side with the following inline:
  ```html
  <script>
    window.__CESDK_LICENSE__ = "<key-from-config.json>";
    window.__CESDK_TEMPLATE_ID__ = "tpl_a4b6c7";
    window.__CESDK_API_BASE__ = "http://localhost:51938";
  </script>
  <script type="module" src="/static/editor/main.js"></script>
  ```
- `main.ts` initializes `CreativeEditorSDK.create({ license: window.__CESDK_LICENSE__, ... })`, loads the scene via `${API_BASE}/scene/{id}`.

### License-handoff path

Wizard writes the key → `config.json` (0600) → server reads it during HTML rendering → inlined into the localhost browser's DOM. No API round-trip, no token, no bundle-constant risk, no AI exposure.

## 7. Render pipeline

```
① Validate tool input (templateId exists, text vars + image slots complete)
② Acquire mutex (single engine, sequential)
③ Engine: load scene  →  engine.scene.loadFromString(...)
④ Set text variables  →  engine.variable.setString(name, value)
⑤ Fill image slots (parallel, max 4 concurrent):
     Build URL: https://image.pollinations.ai/prompt/<urlencoded>?width=W&height=H&nologo=true&model=flux
       Dimensions from engine.block.getFrameWidth/getFrameHeight (fallback 1024×1024)
     block = engine.block.findByName(name)[0]
     fill  = engine.block.getFill(block)
     engine.block.setString(fill, "fill/image/imageFileURI", pollinationsUrl)
     (no asset round-trip — the engine resolves the URL itself at render time)
⑥ Render  →  engine.block.export(pageBlock, { mimeType: "image/png" })
⑦ Persist  →  renders/<templateId>-<unixMs>.png  (tmp+rename)
⑧ Release mutex
⑨ Output: { image-content (base64) + text-content (URL + path) }
```

### Pollinations call

- URL: `https://image.pollinations.ai/prompt/<urlencoded>?width=W&height=H&nologo=true&model=flux`
- Dimensions from the image-slot block frame (`engine.block.getFrameWidth/getFrameHeight`); fallback 1024×1024
- The engine fetches the URL itself at render time — the server doesn't need to pre-download the PNG
- Timeout 30 s, 1× retry with 2 s backoff (only applies if the server pings the URL up-front for a reachability check; not strictly required in the PoC)
- No auth

### Engine lifecycle

- One instance per server process; lazily initialized on the first render; stays warm until server exit.
- **Init with the license** from `config.json`: `CreativeEngine.init({ license: config.licenseKey, baseURL: ... })`. If init fails (missing or invalid license), the calling tool returns the license error from the mapping below.
- Sequential renders via mutex.
- Full scene reload per job (reset engine state).

### Error mapping

| Error type | Tool response |
|---|---|
| Unknown template ID | `"Template tpl_xyz not found. Available: …"` |
| Variable missing in input | `"Missing variables: subtitle. Please complete text_values/image_prompts."` |
| Unknown variable in input | `"Unknown variable 'foobar'. Available: headline, subtitle, background."` |
| Pollinations error/timeout | `"Image generation for 'background' failed (timeout). Please try again."` |
| Engine render error | `"Render failed: <engine message>. Template might be corrupt."` |
| License missing/invalid | `"CE.SDK license missing. Please call cesdk_open_settings."` |

## 8. Container compatibility (OpenClaw)

OpenClaw typically runs in a Docker container. That changes two aspects of the design:

### Browser access via port mapping

The HTTP server binds to `127.0.0.1:51938` *inside* the container. For the host browser to be able to open the editor, the OpenClaw container must explicitly map the ports:

```bash
docker run … -p 51937:51937 -p 51938:51938 …
```

Tool responses contain URLs with `localhost:51938` — they work on the host (Claude Code) and inside the container (OpenClaw with port mapping). Without mapping: the edit URL goes nowhere; documented as a known prerequisite.

### CE.SDK-Node system dependencies

Open — deliberately classified as an implementation risk. To clarify during implementation:

- Which system libs does `@cesdk/node` need on Linux? (libstdc++, fontconfig, freetype, libGL?)
- Does it work in the default OpenClaw container image, or are extra packages required?
- Alpine Linux (musl) vs Debian/Ubuntu (glibc): where are prebuilt binaries available?

Approach: during implementation, the first stop of the E2E test is to spin up an OpenClaw container and run `npx -y @your/cesdk-mcp install`. Error messages → docs update with container prerequisites or a Dockerfile recipe.

## 9. Project structure

```
@your/cesdk-mcp/
├── package.json          # bin: { "cesdk-mcp": "dist/cli/install.js",
│                          #        "cesdk-mcp-server": "dist/server/index.js" }
├── tsconfig.json
├── vite.config.ts        # builds the editor bundle only
├── README.md             # contains the canonical install prompt
│
├── assets/
│   └── base-template.scene
│
├── src/
│   ├── cli/
│   │   └── install.ts                # `npx cesdk-mcp install --client …`
│   ├── wizard/
│   │   ├── server.ts                 # HTTP server, lives only during setup
│   │   ├── index.html
│   │   └── style.css
│   ├── server/
│   │   ├── index.ts                  # MCP runtime entry point (stdio + HTTP)
│   │   ├── mcp-tools.ts              # tool handlers (cesdk_*)
│   │   ├── http-server.ts            # /edit, /scene, /asset, /api
│   │   ├── editor-html.ts            # renders /edit/{id} with inline license
│   │   ├── template-service.ts       # CRUD on scene files
│   │   ├── render-service.ts         # mutex, engine, render job
│   │   ├── pollinations-client.ts    # URL build, fetch, retry, timeout
│   │   ├── storage.ts                # paths, atomic-write, base-template copy
│   │   ├── config.ts                 # read/write config.json
│   │   └── client-config-writer.ts   # registers MCP in Claude Code / OpenClaw
│   ├── editor/                       # Vite project
│   │   ├── index.html
│   │   ├── main.ts                   # CE.SDK default init + onSave hook
│   │   └── templates-dock.ts         # the only piece of custom UI
│   └── shared/
│       ├── types.ts
│       └── id.ts
│
├── dist/                             # npm publish output
│
└── test/
    ├── unit/
    ├── integration/
    └── e2e/
```

Two `bin` entries: `cesdk-mcp` (installer CLI) and `cesdk-mcp-server` (MCP runtime). That decouples the two lifecycles also at the npm layer.

## 10. Test strategy

| Layer | What is tested | How |
|---|---|---|
| **Unit** | Path builders, atomic-write, ID generation, Pollinations URL build, variable-diff validation | Vitest, pure functions, `tmp` directory per test |
| **Integration** | MCP tool handlers, HTTP routes, install CLI, wizard flow, render service | Real CE.SDK engine where possible; `msw` for pollinations.ai; fresh temp `HOME` per test |
| **E2E (manual + script)** | Full workflow through both clients (Claude Code, OpenClaw); incl. container run for OpenClaw | Test script documents the steps; verification by output comparison |

### Security tests (top priority)

- License key must not appear in any MCP tool response (snapshot check + grep across test logs).
- `config.json` has `0600` after wizard run.
- The editor HTML is bound exclusively to `127.0.0.1` (not `0.0.0.0`).

### Deliberately out for the PoC

- Performance benchmarks
- Browser-UI tests of the editor (manual)
- Cross-platform install tests (macOS-first; Linux/Windows post-PoC, with the container test as a Linux proxy)

## 11. Acceptance criteria

For the PoC to count as "done", the following must run end-to-end:

1. **Install via Claude Code:** fresh machine, install prompt → open wizard → enter key → tools are available, no client restart.
2. **Install via OpenClaw (in Docker):** same scenario; container prerequisites (port mappings) documented; CE.SDK-Node dependencies documented during implementation if needed.
3. **Workflow:** `cesdk_create_template` → open edit URL in browser → editor loads, name a variable, place a static logo, mark a background variable, save → `cesdk_generate_image` with text values + background prompt → image appears in chat + file lands under `~/.cesdk-mcp/renders/`.
4. **Reconfig:** `cesdk_open_settings` re-opens the wizard, the key can be changed.
5. **Security:** the license key appears in no tool output and in no log.

## 12. Open items (implementation risks)

- **Final npm package name** — the spec uses `@your/cesdk-mcp` as a placeholder. Choosing the scope/name is up at the start of implementation (e.g. `@imgly/cesdk-mcp`, if coordinated with IMG.LY).
- **CE.SDK-Node system dependencies on Linux/container** (see Section 8). To be clarified during implementation; add a Dockerfile recipe to the docs if needed.
- **OpenClaw MCP-config write path** — where exactly do we register the MCP server in OpenClaw? Verify during implementation (docs unclear).
- **CE.SDK API accuracy** — verified against `@cesdk/node` 1.74.0 (2026-05-08): text variables via `engine.variable.findAll/setString`; image slots via `block.findAllPlaceholders/findByName/getName/getFill` + `setString(fill, "fill/image/imageFileURI", url)`. The Pollinations URL is resolved directly by the engine (no pre-fetch + asset round-trip required). Will be confirmed in the smoke test (Task 22).
