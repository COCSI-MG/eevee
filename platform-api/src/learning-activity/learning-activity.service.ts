import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Class } from 'src/class/entities/class.entity';
import { UserClass } from 'src/user-class/entities/user-class.entity';
import { UserRole } from 'src/user/user-role';
import { RequestContextService } from 'src/request-context/request-context.service';
import { JwtPayload } from 'src/auth/jwt.interface';
import { LearningActivity } from './entities/learning-activity.entity';
import { LearningPracticeAttempt } from './entities/learning-practice-attempt.entity';
import { LearningQuizAttempt } from './entities/learning-quiz-attempt.entity';
import { LearningActivityKind } from './enums/learning-activity-kind.enum';
import { LearningActivityDto } from './dto/learning-activity.dto';
import { SubmitPracticeResultDto } from './dto/submit-practice-result.dto';
import { SubmitQuizDto } from './dto/submit-quiz.dto';
import {
  canonicalJson,
  gradeQuiz,
  publicQuestions,
  validateActivity,
} from './learning-activity.policy';

@Injectable()
export class LearningActivityService {
  constructor(
    @InjectRepository(LearningActivity)
    private readonly activities: Repository<LearningActivity>,
    private readonly db: DataSource,
    private readonly context: RequestContextService,
  ) {}
  private actor(actor?: JwtPayload) {
    const user = actor ?? this.context.getUser();
    if (!user) throw new ForbiddenException();
    return user;
  }
  private canManage(actor?: JwtPayload) {
    const role = this.actor(actor).role;
    return role === UserRole.ADMIN || role === UserRole.TEACHER;
  }
  private async access(
    classId: number,
    manager = this.db.manager,
    actor?: JwtPayload,
  ) {
    const user = this.actor(actor);

    const cls = await manager.findOne(Class, { where: { id: classId } });

    if (!cls) throw new NotFoundException();

    if (
      user.role === UserRole.ADMIN ||
      (user.role === UserRole.TEACHER && cls.teacherId === user.userId)
    )
      return user;

    const classUserManager = await manager.exists(UserClass, {
      where: { classId, userId: user.userId },
    });

    if (user.role === UserRole.STUDENT && classUserManager) return user;

    throw new ForbiddenException();
  }
  private visible(activity: LearningActivity, actor?: JwtPayload) {
    if (
      !this.canManage(actor) &&
      (!activity.published ||
        (activity.startDate && activity.startDate > new Date()))
    )
      throw new NotFoundException();
  }
  private present(activity: LearningActivity, actor?: JwtPayload) {
    return {
      ...activity,
      questions: this.canManage(actor)
        ? activity.questions
        : publicQuestions(activity.questions),
    };
  }
  private async load(
    id: number,
    manager: EntityManager = this.db.manager,
    lock = false,
    actor?: JwtPayload,
  ) {
    const query = manager
      .getRepository(LearningActivity)
      .createQueryBuilder('activity')
      .addSelect('activity.questions')
      .where('activity.id = :id', { id });
    if (lock) query.setLock('pessimistic_write');
    const activity = await query.getOne();
    if (!activity) throw new NotFoundException();
    await this.access(activity.classId, manager, actor);
    this.visible(activity, actor);
    return activity;
  }
  async list(classId: number) {
    const actor = this.actor();
    await this.access(classId, this.db.manager, actor);
    const records = await this.activities.find({
      where: { classId },
      order: { id: 'ASC' },
    });
    return records
      .filter(
        (a) =>
          this.canManage(actor) ||
          (a.published && (!a.startDate || a.startDate <= new Date())),
      )
      .map((a) => this.present(a, actor));
  }
  async get(id: number) {
    return this.getForActor(id, this.actor());
  }
  async getForActor(id: number, actor: JwtPayload) {
    return this.present(
      await this.load(id, this.db.manager, false, actor),
      actor,
    );
  }
  async create(dto: LearningActivityDto, manager?: EntityManager) {
    const actor = this.actor();
    if (!this.canManage(actor)) throw new ForbiddenException();
    validateActivity(dto);
    await this.access(dto.classId, manager ?? this.db.manager, actor);
    const repository = manager
      ? manager.getRepository(LearningActivity)
      : this.activities;
    return repository.save(
      repository.create({
        ...dto,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        practice: dto.practice ?? null,
        questions: dto.questions ?? null,
      }),
    );
  }
  async update(
    id: number,
    dto: LearningActivityDto,
    transactionManager?: EntityManager,
  ) {
    const actor = this.actor();
    if (!this.canManage(actor)) throw new ForbiddenException();
    validateActivity(dto);
    const update = async (manager: EntityManager) => {
      const current = await this.load(id, manager, true, actor);
      if (current.classId !== dto.classId || current.kind !== dto.kind)
        throw new BadRequestException(
          'A turma e o tipo não podem ser alterados.',
        );
      if (
        current.kind === LearningActivityKind.QUIZ &&
        current.feedbackReleased &&
        !dto.feedbackReleased
      )
        throw new ConflictException(
          'O resultado já foi liberado. Crie outro questionário para novos envios.',
        );
      if (
        current.kind === LearningActivityKind.QUIZ &&
        (await manager.exists(LearningQuizAttempt, {
          where: { activityId: id },
        })) &&
        canonicalJson(current.questions) !== canonicalJson(dto.questions)
      )
        throw new ConflictException(
          'Há respostas registradas. Crie outro questionário para mudar as questões.',
        );
      return manager.save(LearningActivity, {
        ...current,
        ...dto,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        practice: dto.practice ?? null,
        questions: dto.questions ?? null,
      });
    };
    return transactionManager
      ? update(transactionManager)
      : this.db.transaction(update);
  }
  async submit(id: number, dto: SubmitQuizDto) {
    return this.submitForActor(id, dto, this.actor());
  }
  async submitForActor(id: number, dto: SubmitQuizDto, actor: JwtPayload) {
    return this.db.transaction((manager) =>
      this.submitWithManager(id, dto, actor, manager),
    );
  }
  async submitWithManager(
    id: number,
    dto: SubmitQuizDto,
    actor: JwtPayload,
    manager: EntityManager,
  ) {
    const activity = await this.load(id, manager, true, actor);
    const userId = actor.userId;
    if (actor.role !== UserRole.STUDENT)
      throw new BadRequestException(
        'Use uma conta de estudante para enviar respostas.',
      );
    if (activity.kind !== LearningActivityKind.QUIZ || !activity.questions)
      throw new BadRequestException('Esta atividade é de prática.');
    if (activity.dueDate && activity.dueDate < new Date())
      throw new ForbiddenException('Prazo encerrado.');
    const count = await manager.count(LearningQuizAttempt, {
      where: { activityId: id, userId },
    });
    if (count >= activity.maxAttempts)
      throw new ForbiddenException('Limite de tentativas atingido.');
    if (activity.feedbackReleased)
      throw new ForbiddenException(
        'O gabarito já foi liberado. Novos envios estão encerrados.',
      );
    const score = gradeQuiz(activity.questions, dto.answers);
    const saved = await manager.save(
      LearningQuizAttempt,
      manager.create(LearningQuizAttempt, {
        activityId: id,
        userId,
        attempt: count + 1,
        answers: dto.answers,
        score,
      }),
    );
    return {
      id: saved.id,
      attempt: saved.attempt,
      createdAt: saved.createdAt,
      score: null,
    };
  }
  async submitPracticeForActor(
    id: number,
    dto: SubmitPracticeResultDto,
    actor: JwtPayload,
  ) {
    return this.db.transaction((manager) =>
      this.submitPracticeWithManager(id, dto, actor, manager),
    );
  }
  async submitPracticeWithManager(
    id: number,
    dto: SubmitPracticeResultDto,
    actor: JwtPayload,
    manager: EntityManager,
  ) {
    const activity = await this.load(id, manager, true, actor);
    const userId = actor.userId;
    if (actor.role !== UserRole.STUDENT)
      throw new BadRequestException(
        'Use uma conta de estudante para enviar respostas.',
      );
    if (activity.kind !== LearningActivityKind.PRACTICE)
      throw new BadRequestException('Esta atividade é de questionário.');
    if (activity.dueDate && activity.dueDate < new Date())
      throw new ForbiddenException('Prazo encerrado.');
    const count = await manager.count(LearningPracticeAttempt, {
      where: { activityId: id, userId },
    });
    if (count >= activity.maxAttempts)
      throw new ForbiddenException('Limite de tentativas atingido.');
    const saved = await manager.save(
      LearningPracticeAttempt,
      manager.create(LearningPracticeAttempt, {
        activityId: id,
        userId,
        attempt: count + 1,
        score: dto.score,
        passes: dto.passes,
        fails: dto.fails,
        report: dto.report,
        resources: dto.resources ?? null,
      }),
    );
    return {
      id: saved.id,
      attempt: saved.attempt,
      createdAt: saved.createdAt,
      score: saved.score,
    };
  }
  async attempts(id: number) {
    return this.attemptsForActor(id, this.actor());
  }
  async attemptsForActor(id: number, actor: JwtPayload) {
    const activity = await this.load(id, this.db.manager, false, actor);
    const user = this.actor(actor);
    const canManage = this.canManage(actor);
    const records = await this.db.getRepository(LearningQuizAttempt).find({
      where: {
        activityId: id,
        ...(canManage ? {} : { userId: user.userId }),
      },
      relations: canManage ? ['user'] : [],
      order: { id: 'DESC' },
      take: 1000,
    });
    const reveal = canManage || activity.feedbackReleased;
    return records.map((a) => ({
      id: a.id,
      attempt: a.attempt,
      userId: a.userId,
      name: canManage ? a.user?.name : undefined,
      createdAt: a.createdAt,
      answers: a.answers,
      score: reveal ? a.score : null,
      feedback: reveal
        ? activity.questions?.map((q) => ({
            questionId: q.id,
            correctChoiceId: q.correctChoiceId,
            explanation: q.explanation,
          }))
        : undefined,
    }));
  }
}
