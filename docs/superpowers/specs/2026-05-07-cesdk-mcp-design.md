# cesdk-mcp — PoC Design

**Status:** Draft
**Datum:** 2026-05-07
**Autor:** Wojtek Gorecki (mit Claude)

Ein lokal installierbarer MCP-Server, der KI-Agenten (Claude Code, OpenClaw) drei Fähigkeiten gibt: Templates anlegen, Templates per Browser-Editor bearbeiten, aus Templates Bilder rendern. Ziel des PoC ist die Validierung des End-to-End-Workflows und der Installation aus einem leeren KI-Client heraus.

## 1. Scope

### Was im PoC enthalten ist

| Bereich | Inhalt |
|---|---|
| Architektur | MCP-Server (stdio), Multi-Client (Claude Code, OpenClaw) |
| Template-Datenmodell | CE.SDK Scene mit benannten Variablen |
| Template-Erstellung durch KI | Nur Kopie eines neutralen Basis-Templates — keine Design-Generierung |
| Template-Editieren | Custom CE.SDK Editor (lokal gebundelt, nicht via iframe) |
| Stil-/Brand-Logik | Nicht enthalten — der Stil entsteht durch User-Edits am Template |
| Bildgenerierung | Pollinations.ai (kostenlos, ohne Auth), Server-seitig integriert |
| Variablen-Typen | Text + Bild |
| Installation | Vollautomatisch durch die KI; Lizenz-Eingabe in Browser-Wizard |

### Was bewusst draußen bleibt (spätere Versionen)

- KI-getriebenes Design oder Style-Anpassung von Templates
- Brand-Kit / Brand-Konsistenz-Logik
- Style-Extraktion aus Referenzposts
- Direkt-Publishing zu Facebook/Instagram
- Authentifizierung, Multi-User, Hosted SaaS
- Variablen-Typen jenseits Text + Bild
- Claude-Desktop-Support (kommt später, vermutlich via `.dxt`)

### Erfolgskriterium

Eine frische Maschine ohne den MCP-Server. Du tippst den kanonischen Install-Prompt in Claude Code (oder OpenClaw). Die KI installiert den Server vollautomatisch (Wizard-URL für Lizenz-Eingabe ausgenommen). Anschließend führst du den Workflow durch:
*neues Template anlegen → editieren im Browser → Bild generieren* — mit beiden Clients, ohne Code-Änderung am Server.

## 2. Architektur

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

### Schlüsselentscheidungen

- **Ein Prozess, zwei Surfaces:** stdio gegenüber dem KI-Client (Tool-Calls), HTTP localhost gegenüber dem Browser (Editor + Assets).
- **Storage = Dateisystem.** Keine DB. Templates als `.scene`, Renders als PNG, alles unter `~/.cesdk-mcp/`.
- **CE.SDK zweimal verwendet:** `@cesdk/cesdk-js` als Editor (lokal gebundelt), `@cesdk/node` als headless Render-Engine.
- **Bildgenerierung = HTTP-Fetch** zu pollinations.ai. Keine API-Keys.
- **Fixe Default-Ports:** Runtime-HTTP `51938`, Wizard-HTTP `51937`. Konfigurierbar in `config.json`. Container-User mappen explizit.

## 3. Installation und Setup-Wizard

Der End-User interagiert ausschließlich per Chat mit der KI. Der Lizenz-Schlüssel darf nie durch den KI-Kontext fließen.

### Ablauf

1. **User → KI:** kanonischer Install-Prompt aus dem README, z. B.
   > *"Installiere den `cesdk-mcp`-Server. Führe `npx -y @your/cesdk-mcp install --client claude-code` aus, prüfe das Ergebnis, und sag mir, wann ich den Wizard öffnen kann."*
2. **KI → Shell:** `npx -y @your/cesdk-mcp install --client <claude-code|openclaw>`. Der Installer-CLI:
   - legt `~/.cesdk-mcp/` an (idempotent),
   - startet einen kleinen Wizard-HTTP-Server auf Port `51937`,
   - gibt URL aus (`http://localhost:51937/setup`) und blockiert bis Wizard-Completion.
3. **KI → User:** "Öffne diesen Link, fülle den Wizard aus, ich warte: `http://localhost:51937/setup`"
4. **User → Browser:** Schmale HTML-Form mit einem Feld (Lizenz-Key). Submit → POST `/save`, Wizard schreibt `~/.cesdk-mcp/config.json` mit `chmod 0600` und beendet sich.
5. **Installer-CLI** (jetzt unblockiert): registriert den MCP-Eintrag im Client (`claude mcp add` für Claude Code; OpenClaw-Pendant), terminiert.
6. **KI → User:** "Setup fertig. Du kannst jetzt direkt loslegen — kein Restart nötig."

### Drei Code-Komponenten, klar abgegrenzte Lebenszeiten

| Komponente | Lebenszeit | Code-Pfad |
|---|---|---|
| Installer-CLI | einmaliger Aufruf | `src/cli/install.ts` |
| Setup-Wizard | nur während Setup | `src/wizard/server.ts` + `src/wizard/index.html` |
| MCP-Server (Runtime) | mit Chat-Session des KI-Clients | `src/server/index.ts` |

### Re-Konfiguration

Das MCP-Tool `cesdk_open_settings` startet den Wizard erneut auf Port `51937` und gibt die URL zurück. Selbe Wizard-Implementierung, kein neuer Pfad.

### Sicherheitsgarantien

- Lizenz-Key fließt nur über: User-Browser → localhost-Wizard → Datei. Kein CLI-Argument, keine Env-Variable, keine API-Antwort.
- `config.json`: `chmod 0600`, nur User-lesbar.
- Im Editor wird der Key über server-side HTML-Inlining bereitgestellt (siehe Sektion 6).

## 4. MCP Tool Surface

Sechs Tools, alle mit `cesdk_`-Prefix.

| Tool | Input | Output (Content-Blocks) |
|---|---|---|
| `cesdk_create_template` | `{ name?: string }` | `text` (id, name, variables, editUrl) |
| `cesdk_list_templates` | `{}` | `text` (Tabelle) |
| `cesdk_get_template` | `{ id: string }` | `text` (Detail) |
| `cesdk_delete_template` | `{ id: string }` | `text` (✓/✗) |
| `cesdk_generate_image` | siehe unten | `image` (PNG base64) **+** `text` (URL + Pfad) |
| `cesdk_open_settings` | `{}` | `text` (wizardUrl) |

### `cesdk_generate_image`-Datenstrukturen

```ts
type GenerateImageInput = {
  templateId: string;
  text_values:   Record<string, string>;  // name → text
  image_prompts: Record<string, string>;  // name → pollinations-prompt
};
```

Zwei flache String-Maps statt diskriminierter Union — LLM-freundlich, keine "exactly-one-of"-Constraints.

**Validierung:** Beide Maps zusammen müssen das Template vollständig abdecken: jede Text-Variable (aus `engine.variable.findAll()`) genau ein Eintrag in `text_values`; jeder benannte Image-Placeholder (aus `engine.block.findAllPlaceholders()` + `getName()`) genau ein Eintrag in `image_prompts`. Server-Fehler mit präzisem Diff bei Mismatch.

### Beispiel-Tool-Call

```ts
cesdk_generate_image({
  templateId: "tpl_a4b6c7",
  text_values: {
    headline: "Mitarbeiter halten – ohne mehr Geld",
    subtitle: "3 Hebel jenseits vom Gehalt"
  },
  image_prompts: {
    background: "modern workplace, warm light, photographic"
  }
})
```

### Beispiel-Tool-Output

```jsonc
{
  "content": [
    { "type": "image", "data": "<base64-png>", "mimeType": "image/png" },
    { "type": "text", "text":
      "✓ Gerendert\nDatei: tpl_a4b6c7-1778147901.png\nURL: http://localhost:51938/asset/tpl_a4b6c7-1778147901.png\nLokal: ~/.cesdk-mcp/renders/tpl_a4b6c7-1778147901.png"
    }
  ]
}
```

## 5. Datenmodell und Storage-Layout

```
~/.cesdk-mcp/
├── config.json                    # 0600 — { "licenseKey": "...", "version": "1",
│                                   #          "httpPort": 51938, "wizardPort": 51937 }
├── base-template.scene            # mitgeliefert, beim 1. Start kopiert
├── templates/
│   ├── tpl_a4b6c7.scene           # CE.SDK Scene (JSON)
│   └── tpl_x9y2z1.scene
└── renders/
    ├── tpl_a4b6c7-1778147901.png  # Filename = <templateId>-<unixMs>.png
    └── …
```

### Format-Entscheidungen

- **Template-ID:** `tpl_<6-Zeichen-base32>` via `nanoid` mit Custom-Alphabet. Bei Kollision Re-Generate.
- **Template-Metadata in der Scene-Datei** über CE.SDK-Metadata-API (`engine.block.setMetadata(pageBlock, key, value)`), Keys unter `cesdk-mcp/`:
  - `cesdk-mcp/name`
  - `cesdk-mcp/createdAt`
  - `cesdk-mcp/version`
- **Variablen NICHT separat verwaltet.** Single-source-of-truth ist die Scene-Datei selbst, gelesen über zwei CE.SDK-Mechanismen:
  - **Text-Variablen** = CE.SDK-Variable-System: `engine.variable.findAll()` (gibt Namen-Liste zurück), `setString(name, value)`, `getString(name)`. Im Scene als `{{name}}`-Placeholder in Text-Blöcken.
  - **Image-Slots** = benannte Image-Placeholder-Blöcke: `engine.block.findAllPlaceholders()` + `engine.block.getName(blockId)`. Befüllt über `engine.block.setString(engine.block.getFill(block), "fill/image/imageFileURI", url)`.

  Beides wird bei jedem Tool-Call frisch aus der Scene gelesen.
- **Renders sind unveränderlich.** Atomic write via `tmp` + rename. Beim `cesdk_delete_template` bleiben Renders liegen (User-Historie).

### Server-Start-Validierung

```
✓ ~/.cesdk-mcp/ existiert (oder anlegen)
✓ config.json existiert + parsbar
✓ licenseKey nicht leer    → bei Fehler: Server startet, alle Tools liefern
                             "Lizenz fehlt — bitte cesdk_open_settings aufrufen."
✓ base-template.scene wurde kopiert
✓ HTTP-Server kann Port 51938 binden
```

## 6. Custom Editor

KISS-Linie: `@cesdk/cesdk-js` mit weitgehend Default-Konfiguration; minimale Custom-Erweiterungen.

### Funktionsumfang v1

- Scene anzeigen, Zoom/Pan (CE.SDK-Default)
- Block-Selektion → Properties (CE.SDK-Default)
- **Text-Variablen anlegen, benennen, mit Text-Blöcken verknüpfen** (CE.SDK-Variable-System, kein Custom-UI)
- **Bild-Slots = benannte Image-Placeholder.** User markiert einen Image-Block über die CE.SDK-Default-UI als Placeholder und vergibt einen Namen — beides Standard-CE.SDK-Funktionen, kein Custom-UI
- **Logos und statische Bilder hinzufügen** über CE.SDK Asset-Library / Upload
- Speichern: CE.SDK `onSave`-Hook → `POST /scene/{id}`
- **Eine einzige Custom-Erweiterung:** ein "Templates"-Dock-Eintrag, der eine Liste aller Templates aus `GET /api/templates` zeigt; Klick auf Eintrag → `window.location.href = "/edit/{id}"`.

### Bewusst NICHT in v1

- Auto-Save (explizites Speichern reduziert Race-Conditions)
- Multi-Page Scenes
- Animation, Video, Audio
- Brand-Settings, Theme-Editor
- Asset-Bibliothek mit KI-Generierung (kommt zum Editor in v2)

### Tech-Stack

- `@cesdk/cesdk-js` als npm-Dependency
- Vite-Build → `dist/editor/`
- Statisch ausgeliefert von `src/server/http-server.ts` unter `/static/editor/*`
- `/edit/{id}` rendert HTML server-seitig mit folgendem Inline:
  ```html
  <script>
    window.__CESDK_LICENSE__ = "<key-aus-config.json>";
    window.__CESDK_TEMPLATE_ID__ = "tpl_a4b6c7";
    window.__CESDK_API_BASE__ = "http://localhost:51938";
  </script>
  <script type="module" src="/static/editor/main.js"></script>
  ```
- `main.ts` initialisiert `CreativeEditorSDK.create({ license: window.__CESDK_LICENSE__, ... })`, lädt die Scene über `${API_BASE}/scene/{id}`.

### Lizenz-Übergabe-Pfad

Wizard schreibt Key → `config.json` (0600) → Server liest beim HTML-Rendering → Inline in DOM des localhost-Browsers. Kein API-Roundtrip, kein Token, kein Bundle-Konstanten-Risiko, kein KI-Kontakt.

## 7. Render-Pipeline

```
① Tool-Input validieren (templateId existiert, Text-Vars + Image-Slots vollständig)
② Mutex acquire (single Engine, sequenziell)
③ Engine: Scene laden  →  engine.scene.loadFromString(...)
④ Text-Variablen setzen  →  engine.variable.setString(name, value)
⑤ Image-Slots befüllen (parallel, max 4 concurrent):
     URL bauen: https://image.pollinations.ai/prompt/<urlencoded>?width=W&height=H&nologo=true&model=flux
       Maße aus engine.block.getFrameWidth/getFrameHeight (Fallback 1024×1024)
     block = engine.block.findByName(name)[0]
     fill  = engine.block.getFill(block)
     engine.block.setString(fill, "fill/image/imageFileURI", pollinationsUrl)
     (kein Asset-Round-Trip — die Engine resolved die URL beim Render selbst)
⑥ Render  →  engine.block.export(pageBlock, { mimeType: "image/png" })
⑦ Persistieren  →  renders/<templateId>-<unixMs>.png  (tmp+rename)
⑧ Mutex release
⑨ Output: { image-content (base64) + text-content (URL + Pfad) }
```

### Pollinations-Aufruf

- URL: `https://image.pollinations.ai/prompt/<urlencoded>?width=W&height=H&nologo=true&model=flux`
- Maße aus dem Block-Frame des Image-Slots (`engine.block.getFrameWidth/getFrameHeight`); Fallback 1024×1024
- Engine fetched die URL selbst beim Render — Server muss das PNG nicht vorher herunterladen
- Timeout 30 s, 1× Retry mit 2 s Backoff (gilt nur, wenn der Server die URL vorab pingen will, z. B. zur Reachability-Prüfung; im PoC nicht zwingend)
- Keine Auth

### Engine-Lebenszyklus

- Eine Instanz pro Server-Prozess; lazy beim ersten Render initialisiert; bleibt warm bis Server-Exit.
- **Init mit Lizenz** aus `config.json`: `CreativeEngine.init({ license: config.licenseKey, baseURL: ... })`. Schlägt der Init fehl (fehlende oder ungültige Lizenz), liefert das aufrufende Tool den Lizenz-Fehler aus dem Mapping unten.
- Sequenzielle Renders via Mutex.
- Pro Job vollständiger Scene-Reload (Engine-State zurücksetzen).

### Fehler-Mapping

| Fehlerart | Tool-Antwort |
|---|---|
| Template-ID unbekannt | `"Template tpl_xyz nicht gefunden. Verfügbare: …"` |
| Variable fehlt im Input | `"Fehlende Variablen: subtitle. Bitte text_values/image_prompts vervollständigen."` |
| Unbekannte Variable im Input | `"Unbekannte Variable 'foobar'. Verfügbare: headline, subtitle, background."` |
| Pollinations-Fehler/Timeout | `"Bildgenerierung für 'background' fehlgeschlagen (Timeout). Bitte erneut versuchen."` |
| Engine-Render-Fehler | `"Render fehlgeschlagen: <Engine-Message>. Template könnte beschädigt sein."` |
| Lizenz fehlt/ungültig | `"CE.SDK-Lizenz fehlt. Bitte cesdk_open_settings aufrufen."` |

## 8. Container-Kompatibilität (OpenClaw)

OpenClaw läuft typischerweise in einem Docker-Container. Das verändert zwei Aspekte des Designs:

### Browser-Zugang über Port-Mapping

Der HTTP-Server bindet auf `127.0.0.1:51938` *innerhalb* des Containers. Damit der Host-Browser den Editor öffnen kann, muss der OpenClaw-Container die Ports explizit mappen:

```bash
docker run … -p 51937:51937 -p 51938:51938 …
```

Tool-Antworten enthalten URLs mit `localhost:51938` — funktionieren auf Host (Claude Code) und Container (OpenClaw mit Port-Mapping). Ohne Mapping: Edit-URL läuft ins Leere; in der Doku als bekannte Voraussetzung dokumentiert.

### CE.SDK-Node-System-Dependencies

Offen — bewusst als Implementation-Risk eingestuft. Während der Implementierung zu klären:

- Welche System-Libs braucht `@cesdk/node` auf Linux? (libstdc++, fontconfig, freetype, libGL?)
- Funktioniert es im Default-OpenClaw-Container-Image, oder braucht es zusätzliche Pakete?
- Alpine-Linux (musl) vs Debian/Ubuntu (glibc): wo gibt es Prebuilt-Binaries?

Vorgehensweise: Bei Implementierung als erste Station des E2E-Tests einen OpenClaw-Container hochfahren und `npx -y @your/cesdk-mcp install` durchlaufen lassen. Fehlermeldungen → Doku-Update mit Container-Voraussetzungen oder Dockerfile-Recipe.

## 9. Projekt-Struktur

```
@your/cesdk-mcp/
├── package.json          # bin: { "cesdk-mcp": "dist/cli/install.js",
│                          #        "cesdk-mcp-server": "dist/server/index.js" }
├── tsconfig.json
├── vite.config.ts        # baut nur den Editor-Bundle
├── README.md             # enthält den kanonischen Install-Prompt
│
├── assets/
│   └── base-template.scene
│
├── src/
│   ├── cli/
│   │   └── install.ts                # `npx cesdk-mcp install --client …`
│   ├── wizard/
│   │   ├── server.ts                 # HTTP-Server, lebt nur während Setup
│   │   ├── index.html
│   │   └── style.css
│   ├── server/
│   │   ├── index.ts                  # MCP-Runtime-Entrypoint (stdio + HTTP)
│   │   ├── mcp-tools.ts              # Tool-Handler (cesdk_*)
│   │   ├── http-server.ts            # /edit, /scene, /asset, /api
│   │   ├── editor-html.ts            # rendert /edit/{id} mit inline License
│   │   ├── template-service.ts       # CRUD auf Scene-Dateien
│   │   ├── render-service.ts         # Mutex, Engine, Render-Job
│   │   ├── pollinations-client.ts    # URL-Build, fetch, retry, timeout
│   │   ├── storage.ts                # Pfade, atomic-write, base-template-Copy
│   │   ├── config.ts                 # config.json lesen/schreiben
│   │   └── client-config-writer.ts   # registriert MCP in Claude Code / OpenClaw
│   ├── editor/                       # Vite-Projekt
│   │   ├── index.html
│   │   ├── main.ts                   # CE.SDK Default-Init + onSave-Hook
│   │   └── templates-dock.ts         # einziges Custom-UI
│   └── shared/
│       ├── types.ts
│       └── id.ts
│
├── dist/                             # npm-Publish-Output
│
└── test/
    ├── unit/
    ├── integration/
    └── e2e/
```

Zwei `bin`-Einträge: `cesdk-mcp` (Installer-CLI) und `cesdk-mcp-server` (MCP-Runtime). Damit sind die zwei Lifecycles auch im npm-Layer entkoppelt.

## 10. Test-Strategie

| Schicht | Was wird getestet | Wie |
|---|---|---|
| **Unit** | Pfad-Builder, atomic-write, ID-Generierung, Pollinations-URL-Build, Variable-Diff-Validierung | Vitest, reine Funktionen, `tmp`-Verzeichnis pro Test |
| **Integration** | MCP-Tool-Handler, HTTP-Routen, Install-CLI, Wizard-Flow, Render-Service | Real CE.SDK Engine wo möglich; `msw` für pollinations.ai; frischer Temp-`HOME` pro Test |
| **E2E (manuell + Skript)** | Voller Workflow durch beide Clients (Claude Code, OpenClaw); incl. Container-Run für OpenClaw | Test-Skript dokumentiert Schritte; Verifikation per Output-Vergleich |

### Sicherheits-Tests (Top-Priorität)

- Lizenz-Key darf in keiner MCP-Tool-Antwort auftauchen (Snapshot-Check + grep über Test-Logs).
- `config.json` hat `0600` nach Wizard-Run.
- Editor-HTML wird ausschließlich an `127.0.0.1` gebunden (nicht `0.0.0.0`).

### Bewusst draußen fürs PoC

- Performance-Benchmarks
- Browser-UI-Tests des Editors (manuell)
- Cross-Platform-Install-Tests (macOS-first; Linux/Windows post-PoC, mit Container-Test als Linux-Stellvertreter)

## 11. Akzeptanzkriterien

Damit das PoC als "fertig" zählt, muss Folgendes durchlaufen:

1. **Install via Claude Code:** Frische Maschine, Install-Prompt → Wizard öffnen → Key eingeben → Tools sind verfügbar, ohne Client-Restart.
2. **Install via OpenClaw (in Docker):** Selbes Szenario; Container-Voraussetzungen (Port-Mappings) dokumentiert; ggf. CE.SDK-Node-Dependencies während Implementierung dokumentiert.
3. **Workflow:** `cesdk_create_template` → Edit-URL im Browser öffnen → Editor lädt, Variable benennen, statisches Logo platzieren, Hintergrund-Variable markieren, speichern → `cesdk_generate_image` mit Text-Werten + Background-Prompt → Bild erscheint im Chat + Datei liegt unter `~/.cesdk-mcp/renders/`.
4. **Re-Konfig:** `cesdk_open_settings` öffnet Wizard erneut, Key kann geändert werden.
5. **Sicherheit:** In keinem Tool-Output und in keinem Log erscheint der Lizenz-Key.

## 12. Offene Punkte (Implementation-Risks)

- **Endgültiger npm-Paketname** — die Spec verwendet `@your/cesdk-mcp` als Platzhalter. Wahl des Scope/Namens steht zu Beginn der Implementierung an (z. B. `@imgly/cesdk-mcp`, sofern abgestimmt mit IMG.LY).
- **CE.SDK-Node-System-Dependencies in Linux/Container** (siehe Sektion 8). Während Implementierung zu klären, ggf. Dockerfile-Recipe in Doku ergänzen.
- **OpenClaw-MCP-Config-Write-Pfad** — Wo genau registrieren wir den MCP-Server in OpenClaw? Während Implementierung verifizieren (Docs unklar).
- **CE.SDK-API-Genauigkeit** — verifiziert gegen `@cesdk/node` 1.74.0 (2026-05-08): Text-Variablen via `engine.variable.findAll/setString`; Image-Slots via `block.findAllPlaceholders/findByName/getName/getFill` + `setString(fill, "fill/image/imageFileURI", url)`. Pollinations-URL wird direkt von der Engine resolved (kein Pre-Fetch + Asset-Round-Trip nötig). Wird im Smoke-Test (Task 22) endgültig bestätigt.
