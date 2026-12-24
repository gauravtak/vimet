import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddRoomHostIndex1798155000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "IDX_rooms_hostId" ON "rooms" ("hostId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_rooms_hostId"`);
  }
}
