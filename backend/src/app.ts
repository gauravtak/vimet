import cors from "cors";
import express, { type Express } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { DataSource } from "typeorm";
import type { Env } from "./config/env.js";
import { errorHandler, HttpError } from "./http/errors.js";
import { roomsRouter } from "./http/rooms.js";
import { usersRouter } from "./http/users.js";
import type { MediaServer } from "./services/media.js";

const limiter = (limit: number) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many attempts. Wait a few minutes and try again." },
  });

export function createApp(env: Env, db: DataSource, media: MediaServer): Express {
  const app = express();
  app.set("trust proxy", env.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN, maxAge: 86400 }));
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ status: "ok" });
  });

  app.use(["/api/v1/users/login", "/api/v1/users/register"], limiter(env.AUTH_RATE_LIMIT));
  app.use("/api/v1/users", usersRouter(db, env.JWT_SECRET));
  app.use("/api/v1/rooms", roomsRouter(db, media, env.JWT_SECRET, limiter(env.JOIN_RATE_LIMIT)));

  app.use(() => {
    throw new HttpError(404, "Not found.");
  });
  app.use(errorHandler);
  return app;
}
