import { MigrationInterface, QueryRunner } from 'typeorm';

export class ActivityExperiences1795362000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE activity_experience_binding (
      "providerId" varchar(63) NOT NULL, "activityId" varchar(128) NOT NULL,
      "experienceId" varchar(63) NOT NULL, "classId" integer NOT NULL REFERENCES class(id),
      "sourceKey" varchar(160) NOT NULL,
      PRIMARY KEY ("providerId","activityId","experienceId"),
      UNIQUE ("experienceId","classId","sourceKey"))`);
    await queryRunner.query(`CREATE TABLE activity_submission_receipt (
      "activityId" integer NOT NULL REFERENCES learning_activity(id),
      "userId" integer NOT NULL REFERENCES "user"(id), "operationId" uuid NOT NULL,
      "payloadHash" varchar(64) NOT NULL, result jsonb NOT NULL,
      PRIMARY KEY ("activityId","userId","operationId"))`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE activity_submission_receipt');
    await queryRunner.query('DROP TABLE activity_experience_binding');
  }
}
