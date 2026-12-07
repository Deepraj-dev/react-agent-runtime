import { defineConfig } from "@playwright/test";
import process from "node:process";

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.mjs",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  use: { baseURL, browserName: "chromium", trace: "retain-on-failure" },
  webServer: {
    command:
      "pnpm --filter @react-agent-runtime/docs exec next start --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
});
