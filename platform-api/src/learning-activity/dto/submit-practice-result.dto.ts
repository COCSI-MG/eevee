export class SubmitPracticeResultDto {
  score!: number;
  passes!: number;
  fails!: number;
  report!: string;
  resources?: Record<string, unknown>;
}
