import { ApiProperty } from '@nestjs/swagger';
import {
  IsNumber,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  Min,
  Matches,
} from 'class-validator';
import { CreateWorkerDto } from 'src/worker/dto/create-worker.dto';

export class CreateSchedulingDto extends CreateWorkerDto {
  @ApiProperty({ required: false, description: 'Reject reuse of a preview already evaluating a different source revision' })
  @IsOptional()
  @IsBoolean()
  requireFreshPreview?: boolean;

  @ApiProperty({ required: false, description: 'Immutable source snapshot ID for this execution' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  sourceSnapshotId?: string;

  @ApiProperty()
  @IsNumber()
  @Min(1, { message: 'assignmentId must be greater than zero' })
  assignmentId: number;

  @ApiProperty()
  @IsString()
  @IsOptional()
  applicationFileContent: string;

  @ApiProperty({
    required: false,
    type: Object,
    additionalProperties: { type: 'string' },
    example: {
      'src/App.tsx':
        "import React from 'react';\\n\\nexport default function App() {\\n  return <h1>Hello</h1>;\\n}\\n",
    },
  })
  @IsOptional()
  @IsObject()
  files: Record<string, string>;
}
