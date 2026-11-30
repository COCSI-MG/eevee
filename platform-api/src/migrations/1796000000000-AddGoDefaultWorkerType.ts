import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGoDefaultWorkerType1796000000000 implements MigrationInterface {
  name = 'AddGoDefaultWorkerType1796000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const type of [
      'assignment_workertype_enum',
      'template_workertype_enum',
    ]) {
      await queryRunner.query(
        `ALTER TYPE "public"."${type}" ADD VALUE IF NOT EXISTS 'go_default'`,
      );
    }
  }

  async down(_queryRunner: QueryRunner): Promise<void> {
    // PostgreSQL cannot remove an enum value without rebuilding the type.
  }
}
