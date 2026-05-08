import { createServer, IncomingMessage } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { atomicWriteFile, ensureDirs, paths } from "../server/storage";

const here = dirname(fileURLToPath(import.meta.url));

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
        const html = await readFile(join(here, "index.html"), "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }
      if (req.method === "GET" && req.url === "/style.css") {
        const css = await readFile(join(here, "style.css"), "utf8");
        res.writeHead(200, { "Content-Type": "text/css" });
        res.end(css);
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
