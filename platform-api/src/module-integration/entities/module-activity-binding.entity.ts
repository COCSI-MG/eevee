import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { LearningActivity } from 'src/learning-activity/entities/learning-activity.entity';

export type ModuleActivityBindingStatus = 'draft' | 'published' | 'retired';

/**
 * Platform-owned assignment of an internal activity to one reviewed module.
 * The UUID is the public activity reference; database primary keys never form
 * part of the module contract.
 */
@Entity('module_activity_binding')
@Unique('UQ_module_activity_binding_module_activity', [
  'moduleId',
  'activityId',
])
@Index('IDX_module_activity_binding_module_status', ['moduleId', 'status'])
@Check(
  'module_activity_binding_status_check',
  "status IN ('draft', 'published', 'retired')",
)
export class ModuleActivityBinding {
  @PrimaryColumn('uuid')
  externalId!: string;

  @Column({ length: 64 })
  moduleId!: string;

  @Column()
  activityId!: number;

  @ManyToOne(() => LearningActivity, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'activityId',
    foreignKeyConstraintName: 'module_activity_binding_activityId_fkey',
  })
  activity!: LearningActivity;

  @Column({ type: 'integer', default: 1 })
  revision!: number;

  @Column({ type: 'varchar', length: 16, default: 'draft' })
  status!: ModuleActivityBindingStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
