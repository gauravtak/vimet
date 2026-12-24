import { defineConfig } from "@playwright/test";

/** Joins real browsers to a real call. Start docker-compose and run the migrations first. */
export default defineConfig({
  testMatch: "*.spec.ts",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5173",
    permissions: ["camera", "microphone"],
    trace: "retain-on-failure",
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--auto-select-desktop-capture-source=Entire screen",
      ],
    },
  },
  webServer: [
    { command: "npm run dev", cwd: "../backend", url: "http://localhost:4000/health", reuseExistingServer: true },
    {
      command: "npm run build && npx vite preview --port 5173 --strictPort",
      cwd: "../client",
      url: "http://localhost:5173",
      reuseExistingServer: true,
    },
  ],
});
