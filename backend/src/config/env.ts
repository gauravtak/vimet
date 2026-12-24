import dotenv from "dotenv";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().default(4000),
  /** Comma-separated list of origins allowed to call the API. */
  CLIENT_ORIGIN: z
    .string()
    .default("http://localhost:5173")
    .transform((value) => value.split(",").map((origin) => origin.trim())),
  /** Number of reverse proxies in front of the API, so rate limits see real client IPs. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  JOIN_RATE_LIMIT: z.coerce.number().int().positive().default(120),
  DB_HOST: z.string().default("localhost"),
  DB_PORT: z.coerce.number().int().default(5432),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  LIVEKIT_URL: z.string().min(1),
  LIVEKIT_API_URL: z.string().optional(),
  LIVEKIT_API_KEY: z.string().min(1),
  LIVEKIT_API_SECRET: z.string().min(1),
  MAX_PARTICIPANTS: z.coerce.number().int().min(2).default(50),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment settings:\n  ${problems.join("\n  ")}`);
  }
  return result.data;
}

export function loadEnv(): Env {
  dotenv.config({ path: `.${process.env.NODE_ENV ?? "development"}.env`, quiet: true });
  return parseEnv(process.env);
}
