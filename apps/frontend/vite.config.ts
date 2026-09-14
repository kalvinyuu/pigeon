import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

export default defineConfig(({ command }) => ({
  plugins: [tailwindcss(), preact({ prefreshEnabled: true })],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  // Relative assets so one build works both at the worker root
  // (pigeon.shopg41.com) and under the shopg41.com/pigeon/ path mount, where
  // the worker injects <base href>.
  base: command === "build" ? "./" : "/",
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3003",
        changeOrigin: true,
      },
    },
  },
  // dev talks to the local API; prod uses window.location.origin (same-origin worker)
  define:
    command === "serve"
      ? { "import.meta.env.VITE_API_URL": JSON.stringify("http://localhost:3003") }
      : {},
}));
