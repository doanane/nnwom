import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The Python server serves the built files from /static/app, so every screen
// is built into frontend/app. `npm run dev` proxies to a running Nnwom.
const server = "http://127.0.0.1:8000";

export default defineConfig({
  base: "/static/app/",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: resolve(__dirname, "../frontend/app"),
    emptyOutDir: true,
    rollupOptions: { input: {
        remote: resolve(__dirname, "remote.html"),
        stage: resolve(__dirname, "stage.html"),
        display: resolve(__dirname, "display.html"),
        operator: resolve(__dirname, "operator.html"),
      } },
  },
  server: {
    proxy: {
      "/api": server,
      "/ws": { target: server, ws: true },
      "/static/fonts": server,
    },
  },
});
