import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { paths } from "./storage.js";
import { loadConfig } from "./config.js";
import { listTemplates, loadSceneText, saveSceneText } from "./template-service.js";
import { renderEditorHtml } from "./editor-html.js";

export type HttpHandle = {
  url: string;
  port: number;
  stop: () => Promise<void>;
};

export async function startHttpServer(opts: { home?: string; port: number }): Promise<HttpHandle> {
  const cfg = await loadConfig(opts.home).catch(() => null);
  const p = paths(opts.home);

  // Captured by handler closure; finalised after listen() resolves so URL building
  // works correctly even when caller passes port: 0 for a random port.
  let resolvedPort = opts.port;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;

      if (req.method === "GET" && path === "/api/templates") {
        const list = await listTemplates({
          home: opts.home,
          httpPort: resolvedPort,
          licenseKey: cfg?.licenseKey,
        });
        return json(res, 200, list);
      }

      if (req.method === "GET" && path.startsWith("/edit/")) {
        if (!cfg) return text(res, 503, "Lizenz fehlt — bitte Wizard ausführen.");
        const id = path.replace("/edit/", "");
        if (!existsSync(join(p.templatesDir, `${id}.scene`))) {
          return text(res, 404, "Template nicht gefunden.");
        }
        const html = await renderEditorHtml({
          templateId: id,
          licenseKey: cfg.licenseKey,
          apiBase: `http://localhost:${resolvedPort}`,
        });
        return htmlResp(res, 200, html);
      }

      if (req.method === "GET" && path.startsWith("/static/editor/")) {
        const filename = path.replace("/static/editor/", "");
        const file = join(editorDistDir(), filename);
        if (!existsSync(file)) return text(res, 404, "Asset not found");
        const data = await readFile(file);
        return raw(res, 200, data, mimeFor(extname(file)));
      }

      if (req.method === "GET" && path.startsWith("/scene/")) {
        const id = path.replace("/scene/", "");
        const data = await loadSceneText({ home: opts.home, id, httpPort: resolvedPort });
        if (!data) return text(res, 404, "Template not found");
        return text(res, 200, data, "application/json");
      }
      if (req.method === "POST" && path.startsWith("/scene/")) {
        const id = path.replace("/scene/", "");
        const body = await readBody(req);
        await saveSceneText({ home: opts.home, id, sceneJson: body, httpPort: resolvedPort });
        return json(res, 200, { ok: true });
      }

      if (req.method === "GET" && path.startsWith("/asset/")) {
        const filename = path.replace("/asset/", "");
        const file = join(p.rendersDir, filename);
        if (!existsSync(file)) return text(res, 404, "Render not found");
        const data = await readFile(file);
        return raw(res, 200, data, "image/png");
      }

      return text(res, 404, "Not Found");
    } catch (err) {
      return text(res, 500, (err as Error).message);
    }
  });

  await new Promise<void>((r) => server.listen(opts.port, "127.0.0.1", r));
  const addr = server.address();
  resolvedPort = typeof addr === "object" && addr ? addr.port : opts.port;

  return {
    url: `http://localhost:${resolvedPort}`,
    port: resolvedPort,
    stop: () => new Promise<void>((r) => server.close(() => r())),
  };
}

function editorDistDir(): string {
  return join(process.cwd(), "dist", "editor");
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}
function text(
  res: ServerResponse,
  status: number,
  body: string,
  contentType = "text/plain; charset=utf-8",
) {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(body);
}
function htmlResp(res: ServerResponse, status: number, body: string) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(body);
}
function raw(res: ServerResponse, status: number, body: Buffer, contentType: string) {
  res.writeHead(status, { "Content-Type": contentType });
  res.end(body);
}
function mimeFor(ext: string): string {
  switch (ext) {
    case ".js":
      return "application/javascript";
    case ".css":
      return "text/css";
    case ".html":
      return "text/html";
    case ".json":
      return "application/json";
    case ".png":
      return "image/png";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}
