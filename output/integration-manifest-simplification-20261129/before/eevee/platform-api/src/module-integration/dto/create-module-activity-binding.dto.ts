import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { LEARNING_MODULE_IDS } from '@cocsi-mg/eevee-learning-module-contracts';

export class CreateModuleActivityBindingDto {
  @IsIn(LEARNING_MODULE_IDS)
  moduleId!: (typeof LEARNING_MODULE_IDS)[number];

  @IsInt()
  @Min(1)
  activityId!: number;

  @IsOptional()
  @IsIn(['draft', 'published', 'retired'])
  status?: 'draft' | 'published' | 'retired';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  revision?: number;

  /** Allows an approved import to preserve an existing public reference. */
  @IsOptional()
  @IsUUID()
  externalId?: string;
}
