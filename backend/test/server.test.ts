import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { startServer } from "../src/server.js";
import { settings } from "./helpers.js";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe("server", () => {
  it("starts, answers and stops", async () => {
    const { server, stop } = await startServer(parseEnv(settings));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://localhost:${port}/health`, { headers: { connection: "close" } });
    expect(res.status).toBe(200);

    await expect(startServer(parseEnv({ ...settings, PORT: String(port) }))).rejects.toThrow(/EADDRINUSE/);
    await stop();
    expect(server.listening).toBe(false);
  });

  it("runs from its settings and stops on a signal", async () => {
    for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
    vi.stubEnv("NODE_ENV", undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const once = vi.spyOn(process, "once");
    await import("../src/index.js");
    expect(log).toHaveBeenCalledWith("Vimet API is running on port 0");
    const stop = once.mock.calls.find(([event]) => event === "SIGTERM")![1] as () => Promise<void>;
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
    await stop();
  });

  it("offers the same database to the migration tool", async () => {
    for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
    const { default: source } = await import("../src/db/data-source.js");
    expect(source.options.database).toBe(settings.DB_NAME);
  });
});
