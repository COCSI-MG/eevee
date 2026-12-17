import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { ModuleActivityBinding } from './module-activity-binding.entity';

/** Stores a completed module mutation result under a caller-provided key. */
@Entity('module_integration_request')
@Unique('UQ_module_integration_request_idempotency', [
  'bindingExternalId',
  'userId',
  'operation',
  'idempotencyKey',
])
@Index('IDX_module_integration_request_binding', ['bindingExternalId'])
export class ModuleIntegrationRequest {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column('uuid')
  bindingExternalId!: string;

  @ManyToOne(() => ModuleActivityBinding, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'bindingExternalId',
    referencedColumnName: 'externalId',
    foreignKeyConstraintName: 'module_integration_request_binding_fkey',
  })
  binding!: ModuleActivityBinding;

  @Column()
  userId!: number;

  @Column({ length: 64 })
  operation!: string;

  @Column({ length: 128 })
  idempotencyKey!: string;

  @Column({ type: 'jsonb', nullable: true })
  result!: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
