import { defineConfig, devices } from "@playwright/test";

const port = 3201;
const demoPort = 3202;
const hostedPort = 3203;
const localPort = 3204;
const hebrewPort = 3205;

export default defineConfig({
  testDir: "./e2e",
  // Every file has a server of its own. Inside a file tests take turns, because one person has one active run.
  workers: 4,
  timeout: 20_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${port}`,
    channel: "chrome",
  },
  // The build is shared. The other servers start when the first one answers.
  webServer: [
    {
      command: `npm run build && npx next start -H 127.0.0.1 -p ${port}`,
      env: { TARGEM_FAKE: "1" },
      url: `http://127.0.0.1:${port}`,
      timeout: 180_000,
    },
    {
      command: `npx next start -H 127.0.0.1 -p ${demoPort}`,
      env: { TARGEM_DEMO: "1" },
      url: `http://127.0.0.1:${demoPort}`,
      timeout: 30_000,
    },
    {
      // As on a public address: visitors, guests and an owner, with every slice in a request of its own.
      command: `npx next start -H 127.0.0.1 -p ${hostedPort}`,
      env: {
        TARGEM_FAKE: "1",
        TARGEM_LAUNCHER: "workflow",
        ADMIN_PASSWORD: "password for tests",
        TARGEM_ORIGIN: `http://127.0.0.1:${hostedPort}`,
        PORT: String(hostedPort),
      },
      url: `http://127.0.0.1:${hostedPort}`,
      timeout: 30_000,
    },
    {
      // A fresh copy without a key. The empty values win over a developer's own .env.local.
      command: `npx next start -H 127.0.0.1 -p ${localPort}`,
      env: { ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", GEMINI_API_KEY: "", ADMIN_PASSWORD: "", TARGEM_ORIGIN: "" },
      url: `http://127.0.0.1:${localPort}`,
      timeout: 30_000,
    },
    {
      command: `npx next start -H 127.0.0.1 -p ${hebrewPort}`,
      env: { TARGEM_FAKE: "1" },
      url: `http://127.0.0.1:${hebrewPort}`,
      timeout: 30_000,
    },
  ],
});
