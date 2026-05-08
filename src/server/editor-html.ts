import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

export async function renderEditorHtml(opts: {
  templateId: string;
  licenseKey: string;
  apiBase: string;
}): Promise<string> {
  // The editor's static index.html is built into dist/editor/index.html by Vite (Task 27).
  // For tests before the editor is built, fall back to a minimal HTML.
  const editorIndex = await tryRead(join(here, "..", "editor", "index.html"));
  const baseHtml =
    editorIndex ??
    `<!doctype html><html><head><title>cesdk-mcp Editor</title></head><body><div id="cesdk"></div></body></html>`;

  const inject = `
<script>
  window.__CESDK_LICENSE__ = ${JSON.stringify(opts.licenseKey)};
  window.__CESDK_TEMPLATE_ID__ = ${JSON.stringify(opts.templateId)};
  window.__CESDK_API_BASE__ = ${JSON.stringify(opts.apiBase)};
</script>
<script type="module" src="/static/editor/main.js"></script>
`;
  return baseHtml.replace("</body>", `${inject}</body>`);
}

async function tryRead(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}
