import type { NextFunction, Request, Response } from "express";
import type { DataSource } from "typeorm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseEnv } from "../src/config/env.js";
import { errorHandler } from "../src/http/errors.js";
import { MediaServer, type RoomClient } from "../src/services/media.js";
import { fakeRoomClient, openDatabase, settings, setup } from "./helpers.js";

let db: DataSource;
beforeAll(async () => void (db = await openDatabase()));
afterAll(() => db.destroy());

describe("app", () => {
  it("reports its health", async () => {
    expect((await setup(db).api.get("/health")).body).toEqual({ status: "ok" });
  });

  it("answers unknown addresses with JSON", async () => {
    const res = await setup(db).api.get("/nowhere");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Not found." });
  });

  it("answers malformed JSON with a 400", async () => {
    const res = await setup(db)
      .api.post("/api/v1/users/login")
      .set("Content-Type", "application/json")
      .send("{oops");
    expect(res.status).toBe(400);
  });

  it("allows only the configured origins", async () => {
    const { api } = setup(db, { CLIENT_ORIGIN: "https://a.example, https://b.example" });
    const allowed = await api.get("/health").set("Origin", "https://b.example");
    const refused = await api.get("/health").set("Origin", "https://evil.example");
    expect(allowed.headers["access-control-allow-origin"]).toBe("https://b.example");
    expect(refused.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("leaves a response alone once it has started", () => {
    const next = vi.fn() as NextFunction;
    const error = new Error("late");
    errorHandler(error, {} as Request, { headersSent: true } as Response, next);
    expect(next).toHaveBeenCalledWith(error);
  });
});

describe("migrations", () => {
  it("can all be undone and applied again", async () => {
    const count = db.migrations.length;
    for (let i = 0; i < count; i++) await db.undoLastMigration();
    expect(await db.query(`SELECT to_regclass('users') AS found`)).toEqual([{ found: null }]);
    expect(await db.runMigrations()).toHaveLength(count);
  });
});

describe("media server", () => {
  const env = parseEnv(settings);
  const withClient = (client: object) => new MediaServer(env, client as RoomClient);

  it("treats people and calls that are already gone as done", async () => {
    const gone = Object.assign(new Error("missing"), { code: "not_found" });
    const client = fakeRoomClient();
    client.deleteRoom.mockRejectedValue(gone);
    client.removeParticipant.mockRejectedValue(gone);
    await expect(withClient(client).closeRoom("r")).resolves.toBeUndefined();
    await expect(withClient(client).removeParticipant("r", "p")).resolves.toBeUndefined();
  });

  it("passes on other failures", async () => {
    const client = fakeRoomClient();
    client.deleteRoom.mockRejectedValue(new Error("down"));
    await expect(withClient(client).closeRoom("r")).rejects.toThrow("down");
  });

  it("connects by itself when no client is supplied", () => {
    expect(new MediaServer(env).url).toBe("ws://media.test");
    expect(new MediaServer({ ...env, LIVEKIT_API_URL: "http://livekit:7880" }).url).toBe("ws://media.test");
  });
});

describe("settings", () => {
  it("lists everything that is wrong", () => {
    expect(() => parseEnv({ ...settings, JWT_SECRET: "short", DB_USER: undefined })).toThrow(
      /DB_USER[\s\S]*JWT_SECRET/,
    );
  });
});
