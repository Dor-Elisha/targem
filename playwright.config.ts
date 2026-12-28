import { defineConfig, devices } from "@playwright/test";

const port = 3201;

export default defineConfig({
  testDir: "./e2e",
  // The server owns one active run, so tests take turns.
  workers: 1,
  timeout: 20_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${port}`,
    channel: "chrome",
  },
  webServer: {
    command: `npm run build && npx next start -H 127.0.0.1 -p ${port}`,
    env: { TARGEM_FAKE: "1" },
    url: `http://127.0.0.1:${port}`,
    timeout: 180_000,
  },
});
