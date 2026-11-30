import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateModuleIntegration1792800000000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "module_activity_binding" (
        "externalId" uuid NOT NULL,
        "moduleId" varchar(64) NOT NULL,
        "activityId" integer NOT NULL,
        "revision" integer NOT NULL DEFAULT 1,
        "status" varchar(16) NOT NULL DEFAULT 'draft',
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_module_activity_binding_externalId" PRIMARY KEY ("externalId"),
        CONSTRAINT "UQ_module_activity_binding_module_activity" UNIQUE ("moduleId", "activityId"),
        CONSTRAINT "module_activity_binding_status_check" CHECK ("status" IN ('draft', 'published', 'retired')),
        CONSTRAINT "module_activity_binding_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "learning_activity"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_module_activity_binding_module_status" ON "module_activity_binding" ("moduleId", "status")',
    );
    await queryRunner.query(`
      CREATE TABLE "module_integration_request" (
        "id" SERIAL NOT NULL,
        "bindingExternalId" uuid NOT NULL,
        "userId" integer NOT NULL,
        "operation" varchar(64) NOT NULL,
        "idempotencyKey" varchar(128) NOT NULL,
        "result" jsonb,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_module_integration_request_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_module_integration_request_idempotency" UNIQUE ("bindingExternalId", "userId", "operation", "idempotencyKey"),
        CONSTRAINT "module_integration_request_binding_fkey" FOREIGN KEY ("bindingExternalId") REFERENCES "module_activity_binding"("externalId") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      'CREATE INDEX "IDX_module_integration_request_binding" ON "module_integration_request" ("bindingExternalId")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX "public"."IDX_module_integration_request_binding"',
    );
    await queryRunner.query('DROP TABLE "module_integration_request"');
    await queryRunner.query(
      'DROP INDEX "public"."IDX_module_activity_binding_module_status"',
    );
    await queryRunner.query('DROP TABLE "module_activity_binding"');
  }
}
