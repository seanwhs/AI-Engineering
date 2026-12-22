import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

// GitHub Pages base path. The deploy workflow sets VITE_BASE to
// /<repository-name>/ ; local dev falls back to "/".
export default defineConfig(() => {
  const base = process.env.VITE_BASE || "/";
  const here = path.dirname(fileURLToPath(import.meta.url));
  return {
    base,
    plugins: [react()],
    resolve: {
      alias: { "@": path.resolve(here, "src") },
    },
    build: {
      chunkSizeWarningLimit: 1500,
      outDir: "dist",
      assetsDir: "assets",
    },
    server: { port: 5173 },
  };
});
