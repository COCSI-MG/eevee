import { MigrationInterface, QueryRunner } from 'typeorm';
export class LearningPracticeAttempts1796800000000
  implements MigrationInterface
{
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE learning_practice_attempt (
      id SERIAL PRIMARY KEY, "activityId" integer NOT NULL REFERENCES learning_activity(id) ON DELETE RESTRICT,
      "userId" integer NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
      attempt integer NOT NULL, score double precision NOT NULL CHECK (score BETWEEN 0 AND 1),
      passes integer NOT NULL, fails integer NOT NULL, report text NOT NULL, resources jsonb,
      "createdAt" timestamptz NOT NULL DEFAULT now(), UNIQUE ("activityId", "userId", attempt))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE learning_practice_attempt');
  }
}
