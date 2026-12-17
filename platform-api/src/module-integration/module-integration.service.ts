import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import {
  isExternalActivityId,
  type IntegrationModuleActivityContextV1,
  type IntegrationModuleAttemptResultV1,
  type IntegrationModuleCatalogEntryV1,
  type IntegrationModuleId,
} from '@cocsi-mg/eevee-integration-module/legacy-assessment';
import { LearningActivityService } from 'src/learning-activity/learning-activity.service';
import { LearningActivityKind } from 'src/learning-activity/enums/learning-activity-kind.enum';
import { PracticeLab } from 'src/learning-activity/enums/practice-lab.enum';
import { LearningActivity } from 'src/learning-activity/entities/learning-activity.entity';
import { SubmitModuleAttemptDto } from './dto/submit-module-attempt.dto';
import { CreateModuleActivityBindingDto } from './dto/create-module-activity-binding.dto';
import {
  ModuleActivityBinding,
  type ModuleActivityBindingStatus,
} from './entities/module-activity-binding.entity';
import { ModuleIntegrationRequest } from './entities/module-integration-request.entity';
import { ModuleIntegrationPrincipal } from './module-integration-auth.service';

function attemptOperation(kind: 'quiz' | 'practice') {
  return `${kind}-attempt-v1`;
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function isActivitySupportedByModule(
  moduleId: IntegrationModuleId,
  activity: LearningActivity,
) {
  if (moduleId === 'sql-practice') {
    return (
      activity.kind === LearningActivityKind.PRACTICE &&
      activity.practice?.lab === PracticeLab.SQL
    );
  }
  if (moduleId === 'terraform-ansible-practice') {
    return (
      activity.kind === LearningActivityKind.PRACTICE &&
      activity.practice?.lab === PracticeLab.TERRAFORM_ANSIBLE
    );
  }
  return (
    (activity.kind === LearningActivityKind.PRACTICE &&
      activity.practice?.lab === PracticeLab.ARCHITECTURE) ||
    activity.kind === LearningActivityKind.QUIZ
  );
}

@Injectable()
export class ModuleIntegrationService {
  constructor(
    @InjectRepository(ModuleActivityBinding)
    private readonly bindings: import('typeorm').Repository<ModuleActivityBinding>,
    @InjectRepository(ModuleIntegrationRequest)
    private readonly requests: import('typeorm').Repository<ModuleIntegrationRequest>,
    @InjectRepository(LearningActivity)
    private readonly activities: import('typeorm').Repository<LearningActivity>,
    private readonly learningActivities: LearningActivityService,
  ) {}

  async createBinding(dto: CreateModuleActivityBindingDto) {
    const activity = await this.activities.findOne({
      where: { id: dto.activityId },
    });
    if (!activity) throw new NotFoundException('Atividade não encontrada.');
    if (!isActivitySupportedByModule(dto.moduleId, activity)) {
      throw new BadRequestException(
        'A atividade não pertence ao domínio do módulo selecionado.',
      );
    }
    return this.bindings.save(
      this.bindings.create({
        externalId: dto.externalId ?? randomUUID(),
        moduleId: dto.moduleId,
        activityId: activity.id,
        revision: dto.revision ?? 1,
        status: dto.status ?? 'draft',
      }),
    );
  }

  async listBindings(moduleId?: IntegrationModuleId) {
    return this.bindings.find({
      where: moduleId ? { moduleId } : {},
      order: { createdAt: 'ASC' },
    });
  }

  async listCatalog(
    principal: ModuleIntegrationPrincipal,
  ): Promise<IntegrationModuleCatalogEntryV1[]> {
    const bindings = await this.bindings.find({
      where: { moduleId: principal.moduleId },
      order: { createdAt: 'ASC' },
    });
    const catalog: IntegrationModuleCatalogEntryV1[] = [];
    for (const binding of bindings) {
      if (binding.status === 'retired') continue;
      try {
        const activity = await this.learningActivities.getForActor(
          binding.activityId,
          principal.user,
        );
        catalog.push(this.catalogEntry(binding, activity));
      } catch (error) {
        // A learner must not distinguish an inaccessible/draft activity from
        // one that was never assigned to the module.
        if (error instanceof NotFoundException) continue;
        throw error;
      }
    }
    return catalog;
  }

  async context(
    principal: ModuleIntegrationPrincipal,
    externalActivityId: string,
  ): Promise<IntegrationModuleActivityContextV1> {
    const binding = await this.bindingFor(
      principal.moduleId,
      externalActivityId,
    );
    if (binding.status === 'retired') {
      throw new NotFoundException('Atividade não encontrada.');
    }
    const activity = await this.learningActivities.getForActor(
      binding.activityId,
      principal.user,
    );
    return {
      ...this.catalogEntry(binding, activity),
      description: activity.description,
      startDate: activity.startDate?.toISOString?.() ?? null,
      dueDate: activity.dueDate?.toISOString?.() ?? null,
      maxAttempts: activity.maxAttempts,
      feedbackReleased: activity.feedbackReleased,
      content:
        activity.kind === LearningActivityKind.PRACTICE
          ? { practice: activity.practice }
          : { questions: activity.questions },
    };
  }

  async submitAttempt(
    principal: ModuleIntegrationPrincipal,
    externalActivityId: string,
    dto: SubmitModuleAttemptDto,
    idempotencyKey: string,
  ): Promise<IntegrationModuleAttemptResultV1> {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey)) {
      throw new BadRequestException('Chave de idempotência inválida.');
    }
    const binding = await this.bindingFor(
      principal.moduleId,
      externalActivityId,
    );
    const activity = await this.learningActivities.getForActor(
      binding.activityId,
      principal.user,
    );
    if (dto.kind === 'quiz' && activity.kind !== LearningActivityKind.QUIZ) {
      throw new BadRequestException('Esta atividade não aceita tentativas.');
    }
    if (
      dto.kind === 'practice' &&
      activity.kind !== LearningActivityKind.PRACTICE
    ) {
      throw new BadRequestException('Esta atividade não aceita tentativas.');
    }

    const operation = attemptOperation(dto.kind);
    const existing = await this.requests.findOne({
      where: {
        bindingExternalId: binding.externalId,
        userId: principal.user.userId,
        operation,
        idempotencyKey,
      },
    });
    if (existing?.result)
      return existing.result as unknown as IntegrationModuleAttemptResultV1;
    if (existing) {
      throw new ConflictException(
        'A solicitação anterior ainda está sendo processada; consulte o histórico antes de repetir.',
      );
    }

    try {
      await this.requests.insert({
        bindingExternalId: binding.externalId,
        userId: principal.user.userId,
        operation,
        idempotencyKey,
        result: null,
      });
    } catch {
      const duplicate = await this.requests.findOne({
        where: {
          bindingExternalId: binding.externalId,
          userId: principal.user.userId,
          operation,
          idempotencyKey,
        },
      });
      if (duplicate?.result)
        return duplicate.result as unknown as IntegrationModuleAttemptResultV1;
      throw new ConflictException(
        'A solicitação anterior ainda está sendo processada; consulte o histórico antes de repetir.',
      );
    }

    let attemptCommitted = false;
    try {
      const saved =
        dto.kind === 'quiz'
          ? await this.learningActivities.submitForActor(
              binding.activityId,
              { answers: dto.answers! },
              principal.user,
            )
          : await this.learningActivities.submitPracticeForActor(
              binding.activityId,
              {
                score: dto.score!,
                passes: dto.passes!,
                fails: dto.fails!,
                report: dto.report!,
                resources: dto.resources,
              },
              principal.user,
            );
      attemptCommitted = true;
      const result: IntegrationModuleAttemptResultV1 = {
        id: String(saved.id),
        attempt: saved.attempt,
        createdAt: saved.createdAt.toISOString(),
        score: saved.score,
      };
      await this.requests.update(
        {
          bindingExternalId: binding.externalId,
          userId: principal.user.userId,
          operation,
          idempotencyKey,
        },
        { result } as any,
      );
      return result;
    } catch (error) {
      // submitForActor/submitPracticeForActor own their transaction. A
      // receipt write can fail after that transaction committed, and a
      // transport failure can make its outcome unknown. Retain the claim so
      // retrying cannot grade twice. Only a known domain rejection before a
      // confirmed commit is retryable.
      if (
        !attemptCommitted &&
        error instanceof HttpException &&
        error.getStatus() >= 400 &&
        error.getStatus() < 500
      ) {
        await this.requests.delete({
          bindingExternalId: binding.externalId,
          userId: principal.user.userId,
          operation,
          idempotencyKey,
        });
      }
      throw error;
    }
  }

  private async bindingFor(moduleId: IntegrationModuleId, externalId: string) {
    if (!isExternalActivityId(externalId)) {
      throw new NotFoundException('Atividade não encontrada.');
    }
    const binding = await this.bindings.findOne({
      where: { externalId, moduleId },
    });
    if (!binding) throw new NotFoundException('Atividade não encontrada.');
    return binding;
  }

  private catalogEntry(
    binding: ModuleActivityBinding,
    activity: Pick<LearningActivity, 'kind' | 'title'>,
  ): IntegrationModuleCatalogEntryV1 {
    return {
      externalActivityId: binding.externalId,
      revision: binding.revision,
      status: binding.status as ModuleActivityBindingStatus,
      kind: activity.kind,
      title: activity.title,
      effectiveAt: binding.updatedAt.toISOString(),
    };
  }
}
