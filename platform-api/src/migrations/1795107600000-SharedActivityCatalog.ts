import { MigrationInterface, QueryRunner } from 'typeorm';
export class SharedActivityCatalog1795107600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "assignment" ADD COLUMN "allowedExperiences" jsonb NOT NULL DEFAULT '["eevee"]'::jsonb`);
    await q.query(`CREATE TABLE activity_binding (
      id uuid PRIMARY KEY, "providerId" varchar(63) NOT NULL, "externalId" varchar(128) NOT NULL,
      "classId" integer NOT NULL REFERENCES class(id) ON DELETE RESTRICT,
      title varchar(160) NOT NULL, description text NOT NULL DEFAULT '', capabilities jsonb NOT NULL,
      published boolean NOT NULL DEFAULT false, "startAt" timestamptz, "dueAt" timestamptz,
      "allowedExperiences" jsonb NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now(),
      UNIQUE ("providerId","externalId","classId"))`);
    await q.query(`CREATE INDEX "IDX_activity_binding_class" ON activity_binding ("classId",published)`);
    await q.query(`CREATE TABLE activity_progress (
      "bindingId" uuid NOT NULL REFERENCES activity_binding(id) ON DELETE RESTRICT,
      "userId" integer NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
      "operationId" uuid NOT NULL, state varchar(20) NOT NULL CHECK (state IN ('in-progress','submitted','completed','failed')),
      "createdAt" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY ("bindingId","userId","operationId"))`);
  }
  async down(q: QueryRunner): Promise<void> {
    const [{ count }] = await q.query(`SELECT count(*)::int AS count FROM activity_progress`);
    if (count) throw new Error('Cannot remove recorded module activity progress; retain the additive schema during rollback.');
    await q.query('DROP TABLE activity_progress');
    await q.query('DROP TABLE activity_binding');
    await q.query('ALTER TABLE assignment DROP COLUMN "allowedExperiences"');
  }
}
