import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Test files share one database, so they run one at a time.
    fileParallelism: false,
    env: { NODE_ENV: "test" },
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "html"],
      thresholds: { 100: true },
    },
  },
});
