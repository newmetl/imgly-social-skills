import { createServer, IncomingMessage } from "node:http";
import { atomicWriteFile, ensureDirs, paths } from "../server/storage.js";

const STYLE_CSS = `body { font-family: system-ui, sans-serif; max-width: 480px; margin: 64px auto; padding: 0 16px; color: #222; }
h1 { font-size: 20px; margin-bottom: 8px; }
form { display: flex; flex-direction: column; gap: 12px; margin-top: 24px; }
label { font-size: 13px; color: #555; }
input { padding: 8px 12px; font: inherit; border: 1px solid #ccc; border-radius: 4px; }
button { padding: 10px 16px; font: inherit; background: #6b46ff; color: white; border: 0; border-radius: 4px; cursor: pointer; }
#status { margin-top: 16px; color: #333; }
code { background: #f3f3f7; padding: 1px 4px; border-radius: 3px; }
`;

const INDEX_HTML = `<!DOCTYPE html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <title>cesdk-mcp Setup</title>
    <link rel="stylesheet" href="/style.css" />
  </head>
  <body>
    <main>
      <h1>cesdk-mcp Setup</h1>
      <p>Bitte trage deinen CE.SDK Lizenz-Schlüssel ein. Er wird lokal in <code>~/.cesdk-mcp/config.json</code> gespeichert (0600).</p>
      <form id="form">
        <label for="licenseKey">CE.SDK Lizenz-Schlüssel</label>
        <input id="licenseKey" name="licenseKey" type="password" required autocomplete="off" />
        <button type="submit">Speichern und fortfahren</button>
      </form>
      <div id="status"></div>
    </main>
    <script>
      document.getElementById("form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const licenseKey = document.getElementById("licenseKey").value.trim();
        const res = await fetch("/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ licenseKey }),
        });
        const status = document.getElementById("status");
        if (res.ok) {
          status.textContent = "✓ Fertig — du kannst dieses Fenster schließen.";
          document.getElementById("form").remove();
        } else {
          status.textContent = "Fehler: " + (await res.text());
        }
      });
    </script>
  </body>
</html>
`;

export type WizardOptions = { home?: string; port: number };
export type WizardHandle = {
  url: string;
  port: number;
  waitForCompletion: Promise<void>;
  stop: () => Promise<void>;
};

export async function startWizard(opts: WizardOptions): Promise<WizardHandle> {
  const p = paths(opts.home);
  await ensureDirs(p);

  let resolveDone!: () => void;
  const waitForCompletion = new Promise<void>((r) => {
    resolveDone = r;
  });

  const server = createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/setup") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(INDEX_HTML);
        return;
      }
      if (req.method === "GET" && req.url === "/style.css") {
        res.writeHead(200, { "Content-Type": "text/css" });
        res.end(STYLE_CSS);
        return;
      }
      if (req.method === "POST" && req.url === "/save") {
        const body = await readBody(req);
        const json = JSON.parse(body);
        const licenseKey = (json.licenseKey ?? "").trim();
        if (!licenseKey) {
          res.writeHead(400);
          res.end("licenseKey is required");
          return;
        }
        const cfg = { licenseKey, version: "1", httpPort: 51938, wizardPort: 51937 };
        await atomicWriteFile(p.config, JSON.stringify(cfg, null, 2), { mode: 0o600 });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        setImmediate(() => resolveDone());
        return;
      }
      res.writeHead(404);
      res.end("Not Found");
    } catch (err) {
      res.writeHead(500);
      res.end((err as Error).message);
    }
  });

  await new Promise<void>((r) => server.listen(opts.port, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port;

  return {
    url: `http://localhost:${port}`,
    port,
    waitForCompletion,
    stop: () => new Promise<void>((r) => server.close(() => r())),
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}
