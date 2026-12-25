import type { Server } from "node:http";
import { createApp } from "./app.js";
import type { Env } from "./config/env.js";
import { createDataSource } from "./db/create-data-source.js";
import { MediaServer } from "./services/media.js";

export async function startServer(env: Env): Promise<{ server: Server; stop: () => Promise<void> }> {
  const db = await createDataSource(env).initialize();
  const app = createApp(env, db, new MediaServer(env));
  const server = await new Promise<Server>((resolve, reject) => {
    const listening = app.listen(env.PORT, (error) => (error ? reject(error) : resolve(listening)));
  });

  const stop = async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.destroy();
  };
  return { server, stop };
}
