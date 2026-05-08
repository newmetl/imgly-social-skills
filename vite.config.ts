import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(here, "src/editor"),
  build: {
    outDir: resolve(here, "dist/editor"),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(here, "src/editor/index.html"),
      output: { entryFileNames: "main.js", assetFileNames: "[name][extname]" },
    },
  },
});
