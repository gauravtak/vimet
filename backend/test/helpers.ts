import type { DataSource } from "typeorm";
import request from "supertest";
import { vi } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv, type Env } from "../src/config/env.js";
import { createDataSource } from "../src/db/create-data-source.js";
import { MediaServer, type RoomClient } from "../src/services/media.js";

/** Tests wipe their database, so they always use a separate one. */
export const settings = {
  PORT: "0",
  DB_HOST: process.env.TEST_DB_HOST ?? "localhost",
  DB_PORT: process.env.TEST_DB_PORT ?? "5432",
  DB_USER: process.env.TEST_DB_USER ?? "vimet",
  DB_PASSWORD: process.env.TEST_DB_PASSWORD ?? "vimet",
  DB_NAME: process.env.TEST_DB_NAME ?? "vimet_test",
  JWT_SECRET: "a-secret-only-for-tests",
  LIVEKIT_URL: "ws://media.test",
  LIVEKIT_API_KEY: "key",
  LIVEKIT_API_SECRET: "media-secret-only-for-tests",
  AUTH_RATE_LIMIT: "1000",
};

export async function openDatabase(): Promise<DataSource> {
  const db = await createDataSource(parseEnv(settings)).initialize();
  await db.dropDatabase();
  await db.runMigrations();
  return db;
}

export function fakeRoomClient(numParticipants = 0) {
  return {
    createRoom: vi.fn().mockResolvedValue({ numParticipants }),
    deleteRoom: vi.fn().mockResolvedValue(undefined),
    removeParticipant: vi.fn().mockResolvedValue(undefined),
  };
}

export function setup(db: DataSource, overrides: Record<string, string> = {}) {
  const env: Env = parseEnv({ ...settings, ...overrides });
  const client = fakeRoomClient();
  const app = createApp(env, db, new MediaServer(env, client as unknown as RoomClient));
  const api = request(app);

  const signUp = async (username: string) => {
    const res = await api
      .post("/api/v1/users/register")
      .send({ username, email: `${username}@example.com`, password: "correct horse" });
    return { ...res.body.user, auth: `Bearer ${res.body.accessToken}` } as {
      id: number;
      auth: string;
    };
  };
  const createRoom = async (auth: string, name = "Standup") =>
    (await api.post("/api/v1/rooms").set("Authorization", auth).send({ name })).body as {
      id: string;
    };
  return { env, client, api, signUp, createRoom };
}
