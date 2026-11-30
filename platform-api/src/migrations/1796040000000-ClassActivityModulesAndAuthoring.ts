import { MigrationInterface, QueryRunner } from 'typeorm';

export class ClassActivityModulesAndAuthoring1796040000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "class" ADD COLUMN IF NOT EXISTS "activityModules" jsonb NOT NULL DEFAULT '["eevee"]'::jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE assignment ADD COLUMN IF NOT EXISTS "activityModuleId" varchar NOT NULL DEFAULT 'eevee'`,
    );
    await queryRunner.query(
      `UPDATE assignment SET "activityModuleId"='ninetails' WHERE "allowedExperiences" ? 'ninetails'`,
    );
    await queryRunner.query(
      `UPDATE assignment SET "allowedExperiences"=jsonb_build_array("activityModuleId")`,
    );
    // Preserve modules already used by a discipline; no activity/history is rewritten.
    await queryRunner.query(`UPDATE "class" c SET "activityModules" = (
      SELECT jsonb_agg(DISTINCT module) FROM (
        SELECT 'eevee'::text AS module
        UNION ALL SELECT jsonb_array_elements_text(a."allowedExperiences") FROM assignment a WHERE a."classId"=c.id
        UNION ALL SELECT b."experienceId" FROM activity_experience_binding b WHERE b."classId"=c.id
        UNION ALL SELECT b."providerId" FROM activity_binding b WHERE b."classId"=c.id
        UNION ALL SELECT 'learning-exercises' WHERE EXISTS (SELECT 1 FROM learning_activity l WHERE l."classId"=c.id)
      ) used
    )`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE assignment DROP COLUMN "activityModuleId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "class" DROP COLUMN "activityModules"`,
    );
  }
}
