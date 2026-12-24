import { loadEnv } from "../config/env.js";
import { createDataSource } from "./create-data-source.js";

/** Used by the TypeORM command line for migrations. */
export default createDataSource(loadEnv());
