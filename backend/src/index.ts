import { loadEnv } from "./config/env.js";
import { startServer } from "./server.js";

const env = loadEnv();
const { stop } = await startServer(env);
console.log(`Vimet API is running on port ${env.PORT}`);

process.once("SIGTERM", stop);
process.once("SIGINT", stop);
