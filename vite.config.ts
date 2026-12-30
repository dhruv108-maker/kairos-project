import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import fs from "fs/promises";
import svgr from "@svgr/rollup";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Kairos FastAPI backend runs on 9001 in local development.
  // An explicit KAIROS_API_PROXY_TARGET can still override this default.
  const apiTarget = env.KAIROS_API_PROXY_TARGET || "http://127.0.0.1:9001";

  return {
    resolve: {
      alias: {
        src: resolve(__dirname, "src"),
        "@": resolve(__dirname, "src"),
      },
    },
    server: {
      proxy: {
        "/api": {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
    optimizeDeps: {
      esbuildOptions: {
        plugins: [
          {
            name: "load-js-files-as-tsx",
            setup(build: { onLoad: (options: { filter: RegExp }, callback: (args: { path: string }) => Promise<{ loader: "tsx"; contents: string }>) => void }) {
              build.onLoad({ filter: /src\\.*\.js$/ }, async (args) => ({
                loader: "tsx",
                contents: await fs.readFile(args.path, "utf8"),
              }));
            },
          },
        ],
      },
    },
    plugins: [svgr(), react()],
  };
});
