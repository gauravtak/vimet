import "reflect-metadata";
import { DataSource } from "typeorm";
import type { Env } from "../config/env.js";
import { Room } from "./entities/room.entity.js";
import { User } from "./entities/user.entity.js";
import { CreateUserTable1771746743721 } from "./migrations/1771746743721-CreateUserTable.js";
import { CreateRoomTable1771746873538 } from "./migrations/1771746873538-CreateRoomTable.js";
import { AddColumnNameToRoomTable1772873215164 } from "./migrations/1772873215164-AddColumnNameToRoomTable.js";
import { CreateRoomParticipantTable1772874686738 } from "./migrations/1772874686738-CreateRoomParticipantTable.js";
import { AddRoomHostIndex1798155000000 } from "./migrations/1798155000000-AddRoomHostIndex.js";
import { AddRoomLock1798186000000 } from "./migrations/1798186000000-AddRoomLock.js";

type DbEnv = Pick<Env, "DB_HOST" | "DB_PORT" | "DB_USER" | "DB_PASSWORD" | "DB_NAME">;

export function createDataSource(env: DbEnv): DataSource {
  return new DataSource({
    type: "postgres",
    host: env.DB_HOST,
    port: env.DB_PORT,
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    synchronize: false,
    entities: [User, Room],
    migrations: [
      CreateUserTable1771746743721,
      CreateRoomTable1771746873538,
      AddColumnNameToRoomTable1772873215164,
      CreateRoomParticipantTable1772874686738,
      AddRoomHostIndex1798155000000,
      AddRoomLock1798186000000,
    ],
  });
}
