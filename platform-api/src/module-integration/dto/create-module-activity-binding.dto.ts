import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { INTEGRATION_MODULE_IDS } from '@cocsi-mg/eevee-integration-module/legacy-assessment';

export class CreateModuleActivityBindingDto {
  @IsIn(INTEGRATION_MODULE_IDS)
  moduleId!: (typeof INTEGRATION_MODULE_IDS)[number];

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
