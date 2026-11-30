import { MigrationInterface, QueryRunner } from 'typeorm';

/** Additive bridge for columns historically created outside the migration chain. */
export class ReconcileLegacyFoundation1788317999999 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE "attempt" ADD COLUMN IF NOT EXISTS "createdAt" timestamp NOT NULL DEFAULT now()`,
    );
    await q.query(
      `ALTER TABLE "attempt" ADD COLUMN IF NOT EXISTS "receivedWork" jsonb`,
    );
    await q.query(
      `DO $$ BEGIN CREATE TYPE "public"."attempt_status_enum" AS ENUM ('pending','running','completed','enqueded','failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    );
    if (!(await q.hasColumn('attempt', 'status'))) {
      // Legacy completed grade/report rows had no lifecycle column. Retain
      // their completed meaning; an empty queued row remains pending.
      await q.query(
        `ALTER TABLE "attempt" ADD COLUMN "status" "public"."attempt_status_enum"`,
      );
      await q.query(
        `UPDATE "attempt" SET status=CASE WHEN "isAcceptable" OR passes>0 OR fails>0 OR length(report)>0 THEN 'completed' ELSE 'pending' END::"public"."attempt_status_enum"`,
      );
      await q.query(
        `ALTER TABLE "attempt" ALTER COLUMN status SET DEFAULT 'pending', ALTER COLUMN status SET NOT NULL`,
      );
    }
    await q.query(
      `ALTER TABLE "assignment" ADD COLUMN IF NOT EXISTS "createdById" integer REFERENCES "user"(id)`,
    );
    await q.query(
      `ALTER TABLE "assignment" ADD COLUMN IF NOT EXISTS "initSqlScript" text`,
    );
    await q.query(
      `ALTER TABLE "assignment" ADD COLUMN IF NOT EXISTS "boilerplateFilePath" varchar`,
    );
    await q.query(
      `ALTER TABLE "class" ADD COLUMN IF NOT EXISTS "description" varchar`,
    );
    if (!(await q.hasColumn('user_class', 'id'))) {
      await q.query(`ALTER TABLE "user_class" ADD COLUMN id SERIAL NOT NULL`);
    }
    // Keep the historical enrollment primary key and any established IDs.
    await q.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_class_surrogate_id" ON "user_class" (id)`,
    );
    await q.query(
      `DO $$ BEGIN CREATE TYPE "public"."template_param_type_enum" AS ENUM ('OBJECT','STRING','NUMBER','BOOLEAN'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    );
    await q.query(
      `ALTER TABLE "template_param" ADD COLUMN IF NOT EXISTS type "public"."template_param_type_enum" NOT NULL DEFAULT 'STRING'`,
    );
    await q.query(`ALTER TABLE template ALTER COLUMN "filePath" DROP NOT NULL`);
    // Add labels only: existing enum values (including legacy aliases), rows,
    // and dependent database objects remain intact. No new label is consumed
    // in this transaction, which also supports an existing production type.
    for (const type of [
      'assignment_workertype_enum',
      'template_workertype_enum',
    ]) {
      for (const value of [
        'node_default',
        'javascript_default',
        'node_nestjs',
        'node_reactjs_cypress',
        'node_grpcjs',
        'node_nextjs_cypress',
        'node_default_postgresql',
        'node_nestjs_postgresql',
        'node_teraorm',
        'python_default',
      ]) {
        await q.query(
          `ALTER TYPE "public"."${type}" ADD VALUE IF NOT EXISTS '${value}'`,
        );
      }
    }
    await q.query(
      `DO $$ BEGIN CREATE TYPE "public"."scheduling_preview_runs_status_enum" AS ENUM ('pending','running','completed','failed','cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    );
    if (!(await q.hasTable('scheduling_preview_runs')))
      await q.query(`CREATE TABLE scheduling_preview_runs (
      id SERIAL PRIMARY KEY, "userId" integer NOT NULL, "assignmentId" integer NOT NULL,
      status "public"."scheduling_preview_runs_status_enum" NOT NULL DEFAULT 'pending',
      "jobName" varchar, "isAcceptable" boolean, score double precision, passes integer, fails integer,
      report text DEFAULT '', "errorMessage" text, "completedAt" timestamp,
      "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now())`);
  }
  async down(): Promise<void> {
    // Existing deployments may already own and use these columns. Never remove
    // historical student work or reset its status during a release rollback.
  }
}
