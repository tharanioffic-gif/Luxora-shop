import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// Every run gets its own database, uploads folder and ports, so it never touches your local data.
const here = dirname(fileURLToPath(import.meta.url));
const backend = resolve(here, "../../backend");
const venv = [join(backend, ".venv/Scripts/python.exe"), join(backend, ".venv/bin/python")].find(existsSync);
const data = (process.env.E2E_DATA ??= mkdtempSync(join(tmpdir(), "luxora-e2e-"))).replace(/\\/g, "/");
const API = "http://127.0.0.1:8100";
const WEB = "http://localhost:5183";

export default defineConfig({
  testDir: here,
  outputDir: join(here, "../test-results"),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 2,
  use: { baseURL: WEB, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `"${venv ?? "python"}" -m uvicorn app.main:app --port 8100`,
      cwd: backend,
      url: `${API}/health`,
      timeout: 120_000,
      env: {
        ENVIRONMENT: "development",
        DATABASE_URL: `sqlite:///${data}/e2e.db`,
        UPLOAD_DIR: `${data}/uploads`,
        PRIVATE_UPLOAD_DIR: `${data}/private`,
        FRONTEND_URL: WEB,
        BACKEND_CORS_ORIGINS: WEB,
        AUTH_RATE_LIMIT_PER_MINUTE: "200",
        RATE_LIMIT_PER_MINUTE: "5000",
        // No outside services during tests, whatever is in your own .env file.
        RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", SMTP_HOST: "", GEMINI_API_KEY: "", OPENAI_API_KEY: "", TRYON_PROVIDER: "", CLOUDINARY_CLOUD_NAME: "",
      },
    },
    { command: "npx vite --port 5183 --strictPort", cwd: resolve(here, ".."), url: WEB, timeout: 60_000, env: { API_PROXY: API } },
  ],
});
