import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CreateSchedulingDto } from './dto/create-scheduling.dto';
import { AttemptService } from 'src/attempt/attempt.service';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { AssignmentService } from 'src/assignment/assignment.service';
import { CreateWorkerDto } from 'src/worker/dto/create-worker.dto';
import { AttemptStatus } from 'src/attempt/enums/attempt-status.enum';
import { plainToClass } from 'class-transformer';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { ScorePolicyService } from './score-policy.service';
import {
  NoTemplatesForAssignmentError,
  NoTestFilesGeneratedError,
  SchedulingWorkerPreparationService,
} from './scheduling-worker-preparation.service';
import { WorkerResponse } from 'src/worker/worker.interfaces';
import { WorkerType } from 'src/worker/enum/worker-type.enum';
import { AiReportService } from 'src/ai-report/ai-report.abstract';
import { Assignment } from 'src/assignment/entities/assignment.entity';
import {
  SchedulingPreviewRun,
  SchedulingPreviewRunStatus,
} from './entities/scheduling-preview-run.entity';
import { Repository, In } from 'typeorm';
import { RequestContextService } from 'src/request-context/request-context.service';
import { ExecutionRequestService } from 'src/execution/execution-request.service';
import {
  EXECUTION_COMMAND_QUEUE,
  ExecutionCommand,
  ExecutionSourceSnapshot,
} from '@eevee/execution-contracts';
import { AssignmentAlertService } from 'src/assignment-alert/assignment-alert.service';
import { ClassAccessService } from 'src/auth/class-access.service';
import { UserRole } from 'src/user/user-role';
import { assertClassActivityModule } from 'src/platform/modules/class-activity-modules';
import { JwtPayload } from 'src/auth/jwt.interface';
import {
  readAttemptSource,
  storageScope,
  validateStorageSnapshotReference,
} from 'src/file-storage/source-storage';

@Injectable()
export class SchedulingService {
  private readonly logger = new Logger(SchedulingService.name);

  constructor(
    private readonly executionRequestService: ExecutionRequestService,
    private readonly attemptService: AttemptService,
    private readonly assignmentService: AssignmentService,
    private readonly scorePolicyService: ScorePolicyService,
    private readonly schedulingWorkerPreparationService: SchedulingWorkerPreparationService,
    private readonly requestContextService: RequestContextService,
    private readonly aiReportService: AiReportService,
    @InjectRepository(SchedulingPreviewRun)
    private readonly schedulingPreviewRunRepository: Repository<SchedulingPreviewRun>,
    @InjectQueue(EXECUTION_COMMAND_QUEUE)
    private readonly evaluationQueue: Queue,
    @InjectQueue('ai-report-queue') private readonly aiReportQueue: Queue,
    private readonly assignmentAlertService: AssignmentAlertService,
    private readonly classAccess: ClassAccessService,
  ) {}

  private async resolveSourceSnapshot(dto: CreateSchedulingDto, kind: ExecutionSourceSnapshot['kind']) {
    const answerKey = kind === 'answer-key';
    if (!dto.sourceSnapshotId) {
      if (answerKey) throw new BadRequestException('An answer-key snapshot is required');
      return;
    }
    if (dto.files != null || dto.applicationFileContent != null) {
      throw new BadRequestException('Supply a snapshot or inline code, never both');
    }
    await this.classAccess.assertAssignmentAccess(dto.assignmentId, answerKey);
    const userId = this.requestContextService.getUser().userId;
    dto.sourceSnapshot = await validateStorageSnapshotReference(
      userId,
      dto.assignmentId,
      dto.sourceSnapshotId,
      kind,
    );
    delete dto.sourceSnapshotId;
  }

  async createAndWait(
    createSchedulingDto: CreateSchedulingDto,
    kind: 'preview' | 'answer-key' = 'preview',
  ) {
    await this.assignmentAlertService.assertCurrentUserNotSuspended(createSchedulingDto.assignmentId);

    const assignment = await this.assignmentService.findOne(
      createSchedulingDto.assignmentId,
      false,
    );

    if (!assignment) throw new BadRequestException('Assignment not found');
    assertClassActivityModule(assignment.class, assignment.activityModuleId ?? 'eevee');
    await this.resolveSourceSnapshot(createSchedulingDto, kind);
    this.logger.debug({
      message: 'Assignment found',
      assignmentId: assignment.id,
    });

    this.logger.debug({
      message: 'Running worker synchronously',
      kind,
      workerType: assignment.workerType,
    });

    const workerResult = await this.prepareAndRunWorker({
      assignment,
      baseWorkerData: {
        ...createSchedulingDto,
      },
      jobName: `${kind}-assignment-${assignment.id}-${Date.now()}`,
    });
    if (!workerResult) {
      throw new BadRequestException('No test files available for execution.');
    }

    this.logger.debug({
      message: 'Worker execution completed',
      assignmentId: assignment.id,
    });

    const score = this.scorePolicyService.calculateScore(workerResult);
    const isAcceptable = this.scorePolicyService.isAcceptable(score);

    return {
      assignmentId: createSchedulingDto.assignmentId,
      isAcceptable,
      score,
      report: workerResult.completeTrace,
      fails: workerResult.failures,
      passes: workerResult.passes,
    };
  }

  async createSchedulingJobAsync(createSchedulingDto: CreateSchedulingDto) {
    this.logger.debug({
      message: 'Creating scheduling job asynchronously',
      assignmentId: createSchedulingDto.assignmentId,
    });

    await this.assignmentAlertService.assertCurrentUserNotSuspended(
      createSchedulingDto.assignmentId,
    );
    const assignment = await this.assignmentService.findOne(
      createSchedulingDto.assignmentId,
      false,
    );
    if (!assignment) throw new BadRequestException('Assignment not found');
    assertClassActivityModule(assignment.class, assignment.activityModuleId ?? 'eevee');

    await this.assignmentService.assertSubmissionOpen(assignment.id);

    const isUserAbleToAttempt =
      await this.attemptService.isUserAbleToAttemptAssignment(
        createSchedulingDto.assignmentId,
      );
    if (!isUserAbleToAttempt)
      throw new UnprocessableEntityException(
        'User is not able to attempt this assignment',
      );

    const currentAssignmentsUserAttempts =
      await this.attemptService.findAllByAssignmentAndCurrentUser(
        createSchedulingDto.assignmentId,
      );

    if (
      assignment.maxAttempts &&
      this.isUserReachedMaxAttempt(
        assignment.maxAttempts,
        currentAssignmentsUserAttempts.length,
      )
    ) {
      throw new BadRequestException('Max attempts reached');
    }

    await this.resolveSourceSnapshot(createSchedulingDto, 'submission');

    this.logger.log('Sending scheduling job to BullMQ');

    const workerData = await this.schedulingWorkerPreparationService.prepare({
      assignment,
      baseWorkerData: plainToClass(CreateWorkerDto, {
        sourceSnapshot: createSchedulingDto.sourceSnapshot,
        files: createSchedulingDto.files,
        applicationFileContent: createSchedulingDto.applicationFileContent,
      }),
    });

    const newAttempt = await this.attemptService.create({
      assignmentId: createSchedulingDto.assignmentId,
      attempt: currentAssignmentsUserAttempts.length + 1,
      isAcceptable: false,
      score: 0,
      report: '',
      fails: 0,
      passes: 0,
      status: AttemptStatus.PENDING,
      receivedWork: createSchedulingDto.files ?? undefined,
      sourceSnapshotId: createSchedulingDto.sourceSnapshot?.id,
    });

    const message: ExecutionCommand = {
      target: { kind: 'attempt', id: newAttempt.id, userId: newAttempt.userId },
      jobName: `attempt-${newAttempt.id}-worker`,
      workerType: assignment.workerType,
      workerData,
    };

    await this.evaluationQueue.add('evaluate-code', message);

    this.logger.log(`Scheduling job created with attempt ID: ${newAttempt.id}`);

    return newAttempt;
  }

  async createPreviewRun(createSchedulingDto: CreateSchedulingDto) {
    await this.assignmentAlertService.assertCurrentUserNotSuspended(
      createSchedulingDto.assignmentId,
    );

    const assignment = await this.assignmentService.findOne(
      createSchedulingDto.assignmentId,
      false,
    );

    if (!assignment) {
      throw new BadRequestException('Assignment not found');
    }
    assertClassActivityModule(assignment.class, assignment.activityModuleId ?? 'eevee');

    const user = this.requestContextService.getUser();
    await this.resolveSourceSnapshot(createSchedulingDto, 'preview');

    const existingPreviewRun =
      await this.schedulingPreviewRunRepository.findOne({
        where: {
          userId: user.userId,
          assignmentId: createSchedulingDto.assignmentId,
          status: In([
            SchedulingPreviewRunStatus.PENDING,
            SchedulingPreviewRunStatus.RUNNING,
          ]),
        },
        order: {
          createdAt: 'DESC',
        },
      });

    if (existingPreviewRun) {
      if (createSchedulingDto.requireFreshPreview) {
        throw new ConflictException('A preview is already active. Wait for it to finish before testing a new source snapshot.');
      }
      return existingPreviewRun;
    }

    const previewRun = await this.schedulingPreviewRunRepository.save({
      userId: user.userId,
      assignmentId: createSchedulingDto.assignmentId,
      status: SchedulingPreviewRunStatus.PENDING,
      report: '',
    });

    const jobName = `preview-run-${previewRun.id}-worker`;
    try {
      const baseWorkerData = { ...createSchedulingDto };
      delete baseWorkerData.requireFreshPreview;
      const workerData = await this.schedulingWorkerPreparationService.prepare({
        assignment,
        baseWorkerData,
      });
      const message: ExecutionCommand = {
        target: { kind: 'preview', id: previewRun.id, userId: user.userId },
        jobName,
        workerType: assignment.workerType,
        workerData,
      };

      await this.schedulingPreviewRunRepository.update(previewRun.id, {
        jobName,
      });
      await this.evaluationQueue.add('evaluate-code', message);
    } catch (error) {
      await this.schedulingPreviewRunRepository.update(previewRun.id, {
        status: SchedulingPreviewRunStatus.FAILED,
        errorMessage:
          error instanceof Error ? error.message : 'Preview preparation failed',
        completedAt: new Date(),
      });
    }

    this.logger.log(
      `Preview job created with preview run ID: ${previewRun.id}`,
    );

    return previewRun;
  }

  async getPreviewRunForCurrentUser(previewRunId: number) {
    const user = this.requestContextService.getUser();

    const previewRun = await this.schedulingPreviewRunRepository.findOne({
      where: {
        id: previewRunId,
        userId: user.userId,
      },
    });

    if (previewRun) {
      await this.assignmentAlertService.assertCurrentUserNotSuspended(
        previewRun.assignmentId,
      );
    }
    return previewRun;
  }

  async cancelPreviewRun(previewRunId: number) {
    const previewRun = await this.getPreviewRunForCurrentUser(previewRunId);
    if (!previewRun) {
      throw new BadRequestException('Preview run not found');
    }

    if (
      ![
        SchedulingPreviewRunStatus.PENDING,
        SchedulingPreviewRunStatus.RUNNING,
      ].includes(previewRun.status)
    ) {
      return previewRun;
    }

    if (previewRun.jobName) {
      await this.executionRequestService.cancel(previewRun.jobName);
    }

    await this.schedulingPreviewRunRepository.update(previewRun.id, {
      status: SchedulingPreviewRunStatus.CANCELLED,
      errorMessage: 'Preview run cancelled by user',
      completedAt: new Date(),
    });

    return this.getPreviewRunForCurrentUser(previewRunId);
  }

  async retryAttemptFromAdmin(attemptId: number) {
    const originalAttempt = await this.attemptService.findOne(attemptId);
    if (!originalAttempt) {
      throw new BadRequestException('Attempt not found');
    }
    await this.classAccess.assertAssignmentAccess(
      originalAttempt.assignmentId,
      true,
    );

    if (!originalAttempt.sourceSnapshotId && !originalAttempt.receivedWork) {
      throw new BadRequestException(
        'Attempt does not have stored submission files for retry',
      );
    }
    const sourceSnapshot: ExecutionSourceSnapshot | undefined = originalAttempt.sourceSnapshotId
      ? {
          scope: storageScope(originalAttempt.userId, originalAttempt.assignmentId),
          id: originalAttempt.sourceSnapshotId,
          kind: 'submission',
        }
      : undefined;

    const nextAttemptNumber = await this.attemptService.getNextAttemptNumber(
      originalAttempt.assignmentId,
      originalAttempt.userId,
    );

    const newAttempt = await this.attemptService.createForUser(
      {
        assignmentId: originalAttempt.assignmentId,
        attempt: nextAttemptNumber,
        isAcceptable: false,
        score: 0,
        report: '',
        fails: 0,
        passes: 0,
        status: AttemptStatus.PENDING,
        receivedWork: sourceSnapshot ? undefined : originalAttempt.receivedWork,
        sourceSnapshotId: sourceSnapshot?.id,
      },
      originalAttempt.userId,
    );

    const workerData = plainToClass(CreateWorkerDto, {
      sourceSnapshot,
      files: sourceSnapshot ? undefined : originalAttempt.receivedWork,
      applicationFileContent: sourceSnapshot ? undefined : '',
    });

    const preparedWorkerData =
      await this.schedulingWorkerPreparationService.prepare({
        assignment: originalAttempt.assignment,
        baseWorkerData: workerData,
        attemptId: newAttempt.id,
      });

    const message: ExecutionCommand = {
      target: {
        kind: 'attempt',
        id: newAttempt.id,
        userId: originalAttempt.userId,
      },
      jobName: `attempt-${newAttempt.id}-worker`,
      workerType: originalAttempt.assignment.workerType,
      workerData: preparedWorkerData,
    };

    await this.evaluationQueue.add('evaluate-code', message);

    this.logger.log(
      `Retry scheduling job created with attempt ID: ${newAttempt.id} from original attempt ID: ${originalAttempt.id}`,
    );

    return newAttempt;
  }

  async requestAiFeedback(attemptId: number): Promise<void> {
    const user = this.requestContextService.getUser();

    const attempt = await this.validateAtemptUser(attemptId, user);

    await this.assignmentAlertService.assertCurrentUserNotSuspended(
      attempt.assignmentId,
    );
    if (attempt.status !== AttemptStatus.COMPLETED) {
      throw new BadRequestException('Attempt is not completed');
    }
    if (attempt.refinedReport) return;

    await this.aiReportQueue.add(
      'process-ai-report-job',
      { attemptId },
      { jobId: `ai-report-${attemptId}` },
    );
  }

  async getAiFeedback(attemptId: number): Promise<string | null> {
    const user = this.requestContextService.getUser();

    const attempt = await this.validateAtemptUser(attemptId, user);

    if (user.role !== UserRole.STUDENT && attempt)
      return attempt.refinedReport ?? null;

    await this.assignmentAlertService.assertCurrentUserNotSuspended(
      attempt.assignmentId,
    );
    return this.attemptService.findRefinedReport(attemptId, user.userId);
  }

  async processAiReportJob(attemptId: number): Promise<void> {
    const attempt = await this.attemptService.findOne(attemptId);
    if (!attempt || attempt.status !== AttemptStatus.COMPLETED) return;
    if (attempt.refinedReport) return;

    const refinedReport = await this.generateRefinedReport(
      attempt.report,
      attempt.assignment?.description ?? '',
      await readAttemptSource(attempt),
      attempt.assignment?.workerType,
    );

    if (refinedReport) {
      await this.attemptService.update({ id: attemptId, refinedReport });
    }
  }

  private isUserReachedMaxAttempt(maxAttempts: number, currentAttemps: number) {
    return maxAttempts <= currentAttemps;
  }

  private async prepareAndRunWorker(params: {
    assignment: Assignment;
    baseWorkerData: CreateWorkerDto;
    jobName: string;
    attemptId?: number;
  }): Promise<WorkerResponse | null> {
    const { assignment, baseWorkerData, attemptId, jobName } = params;

    let workerData: CreateWorkerDto;
    try {
      if (assignment.executionMode === 'adhoc') {
        // Run-only projects have no templates/tests by definition. Preserve
        // the submitted files and let the worker execute them directly.
        workerData = { ...baseWorkerData, executionMode: 'adhoc' };
      } else {
        workerData = await this.schedulingWorkerPreparationService.prepare({
          assignment,
          baseWorkerData,
          attemptId,
        });
      }
    } catch (error) {
      if (
        error instanceof NoTemplatesForAssignmentError ||
        error instanceof NoTestFilesGeneratedError
      ) {
        if (attemptId) {
          this.logger.fatal(error.message, `ATTEMPT_ID: ${attemptId}`);
          return null;
        }

        throw new BadRequestException('No test files available for execution.');
      }

      throw error;
    }

    if (!workerData) {
      return null;
    }

    return this.executionRequestService.execute({
      jobName,
      workerType: assignment.workerType,
      workerData,
    });
  }

  private async generateRefinedReport(
    rawReport: string,
    assignmentDescription: string,
    files?: Record<string, string>,
    workerType?: WorkerType,
  ): Promise<string | undefined> {
    try {
      return await this.aiReportService.refineReport(
        rawReport,
        assignmentDescription,
        files,
        workerType,
      );
    } catch (error) {
      this.logger.error(
        `AI report generation failed: ${error instanceof Error ? error.message : error}`,
      );
      return undefined;
    }
  }

  private async validateAtemptUser(
    attemptId: number,
    user: JwtPayload,
  ): Promise<Attempt> {
    const attempt = await this.attemptService.findOne(attemptId);

    if (!attempt) throw new NotFoundException('Attempt not found');

    if (user.role === UserRole.STUDENT) {
      if (attempt.userId !== user.userId)
        throw new NotFoundException('Attempt not found');

      await this.classAccess.assertAssignmentAccess(attempt.assignmentId);
    } else {
      await this.classAccess.assertAssignmentAccess(attempt.assignmentId, true);
    }

    return attempt;
  }
}
