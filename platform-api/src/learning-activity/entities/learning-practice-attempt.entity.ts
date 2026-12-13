import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from 'src/user/entities/user.entity';
import { LearningActivity } from './learning-activity.entity';

@Entity('learning_practice_attempt')
@Unique('learning_practice_attempt_activityId_userId_attempt_key', [
  'activityId',
  'userId',
  'attempt',
])
@Check('learning_practice_attempt_score_check', 'score BETWEEN 0 AND 1')
export class LearningPracticeAttempt {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  activityId!: number;

  @ManyToOne(() => LearningActivity, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'activityId',
    foreignKeyConstraintName: 'learning_practice_attempt_activityId_fkey',
  })
  activity!: LearningActivity;

  @Column()
  userId!: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'learning_practice_attempt_userId_fkey',
  })
  user!: User;

  @Column()
  attempt!: number;

  @Column({ type: 'double precision' })
  score!: number;

  @Column()
  passes!: number;

  @Column()
  fails!: number;

  @Column({ type: 'text' })
  report!: string;

  @Column({ type: 'jsonb', nullable: true })
  resources!: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
