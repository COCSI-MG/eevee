import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { QuizAnswerDto } from 'src/learning-activity/dto/quiz-answer.dto';

export class SubmitModuleAttemptDto {
  @IsIn(['quiz', 'practice'])
  kind!: 'quiz' | 'practice';

  @ValidateIf((dto: SubmitModuleAttemptDto) => dto.kind === 'quiz')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => QuizAnswerDto)
  answers?: QuizAnswerDto[];

  @ValidateIf((dto: SubmitModuleAttemptDto) => dto.kind === 'practice')
  @IsNumber()
  @Min(0)
  @Max(1)
  score?: number;

  @ValidateIf((dto: SubmitModuleAttemptDto) => dto.kind === 'practice')
  @IsInt()
  @Min(0)
  passes?: number;

  @ValidateIf((dto: SubmitModuleAttemptDto) => dto.kind === 'practice')
  @IsInt()
  @Min(0)
  fails?: number;

  @ValidateIf((dto: SubmitModuleAttemptDto) => dto.kind === 'practice')
  @IsString()
  @MaxLength(20000)
  report?: string;

  @IsOptional()
  @ValidateIf((dto: SubmitModuleAttemptDto) => dto.kind === 'practice')
  @IsObject()
  resources?: Record<string, unknown>;
}
