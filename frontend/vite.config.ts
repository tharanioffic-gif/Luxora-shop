import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const api = { target: process.env.API_PROXY || "http://localhost:8000", changeOrigin: true };

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": api, "/uploads": api } },
  preview: { proxy: { "/api": api, "/uploads": api } },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test-setup.ts",
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
