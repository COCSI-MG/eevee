import { WorkerType } from 'src/worker/enum/worker-type.enum';
import { assertClassActivityModule } from 'src/platform/modules/class-activity-modules';
import { findEnabledPlatformModule } from 'src/platform/modules/module-registry';
import { mergeDependencies, splitDependencies } from 'src/utils/dependencies';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AssignmentTemplateDto,
  CreateAssignmentDto,
} from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Assignment } from './entities/assignment.entity';
import {
  Brackets,
  DataSource,
  EntityManager,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { RequestContextService } from 'src/request-context/request-context.service';
import { ClassService } from 'src/class/class.service';
import { AssignmentTemplate } from './entities/assignment-template.entity';
import { AssignmentParam } from './entities/assignment-param.entity';
import { Template } from 'src/template/entities/template.entity';
import { TemplateParam } from 'src/template/entities/template-param.entity';
import { promises as fs } from 'fs';
import * as path from 'path';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { readAttemptSource } from 'src/file-storage/source-storage';
import { canonicalWorkerType } from 'src/worker/enum/worker-type.enum';
import { AttemptStatus } from 'src/attempt/enums/attempt-status.enum';
import { AssignmentUserAlert } from 'src/assignment-alert/entities/assignment-user-alert.entity';
import { ListAssignmentsQueryDto } from './dto/list-assignments.query.dto';
import {
  PaginatedResult,
  buildPaginationMeta,
  buildPaginationParams,
} from 'src/common/pagination/pagination';
import {
  AssignmentAlertService,
  DEFAULT_ASSIGNMENT_ALERT_POLICY,
} from 'src/assignment-alert/assignment-alert.service';
import { UserRole } from 'src/user/user-role';
import { ClassAccessService } from 'src/auth/class-access.service';
import { ClassAssignmentSummaryDto } from './dto/class-assignment-summary.dto';
import { AssignmentListItem } from './dto/assignment-list-item.dto';
import { UserClass } from 'src/user-class/entities/user-class.entity';

type ClassAssignmentSummaryUser = {
  userId: number;
  role: UserRole;
};

type ClassAssignmentSummaryRow = {
  assignment_id: number | string;
  title: string;
  description: string;
  start_date: Date | null;
  due_date: Date | null;
  answer_key_id: number | string | null;
  answer_key_visible: boolean;
  suspension_alert_limit: number | string;
  last_attempt_assignment_id: number | string | null;
  last_attempt_status: string | null;
  last_attempt_score: number | string | null;
  last_attempt_is_acceptable: boolean | null;
  has_accepted_attempt: boolean | string;
  active_alert_count?: number | string;
};

@Injectable()
export class AssignmentService {
  private readonly logger = new Logger(AssignmentService.name);

  constructor(
    @InjectRepository(Assignment)
    private readonly assignmentRepository: Repository<Assignment>,
    @InjectRepository(AssignmentTemplate)
    private readonly assignmentTemplateRepository: Repository<AssignmentTemplate>,
    @InjectRepository(AssignmentParam)
    private readonly assignmentParamsRepository: Repository<AssignmentParam>,
    @InjectRepository(Template)
    private readonly templateRepository: Repository<Template>,
    @InjectRepository(TemplateParam)
    private readonly templateParamRepository: Repository<TemplateParam>,
    @InjectRepository(Attempt)
    private readonly attemptRepository: Repository<Attempt>,
    private readonly classservice: ClassService,
    private dataSource: DataSource,
    private readonly requestContextService: RequestContextService,
    private readonly assignmentAlertService: AssignmentAlertService,
    private readonly classAccess: ClassAccessService,
  ) {}

  private async assertTemplatesCompatibleWithWorkerType(options: {
    templates: AssignmentTemplateDto[];
    workerType: Assignment['workerType'];
    classId: number;
    templateRepo?: Repository<Template>;
    templateParamRepo?: Repository<TemplateParam>;
  }): Promise<void> {
    const templateRepo = options.templateRepo ?? this.templateRepository;
    const templateIds = options.templates.map((t) => t.templateId);
    if (!templateIds.length) return;

    const found = await templateRepo.find({
      where: { id: In(templateIds) },
      select: { id: true, workerType: true, classId: true },
    });

    if (found.length !== templateIds.length) {
      const foundIds = new Set(found.map((t) => t.id));
      const missing = templateIds.filter((id) => !foundIds.has(id));
      throw new NotFoundException(
        `Template(s) not found: ${missing.join(', ')}`,
      );
    }

    const incompatible = found.filter(
      (t) => canonicalWorkerType(t.workerType) !== canonicalWorkerType(options.workerType),
    );
    if (incompatible.length) {
      throw new ForbiddenException(
        `Template(s) not compatible with workerType=${options.workerType}: ${incompatible
          .map((t) => t.id)
          .join(', ')}`,
      );
    }

    if (found.some((t) => t.classId !== options.classId)) {
      throw new ForbiddenException(
        'A template can only be used by assignments in its own class.',
      );
    }

    const paramIds = options.templates.flatMap((item) => {
      return item.params.map((param) => param.templateParamId);
    });

    if (paramIds.length) {
      const templateParam =
        options.templateParamRepo ?? this.templateParamRepository;

      const params = await templateParam.find({
        select: {
          id: true,
          templateId: true,
        },
        where: {
          id: In(paramIds),
        },
      });

      const paramById = new Map(
        params.map((param) => [param.id, param.templateId]),
      );
      const findTempalteParams = paramIds.some(
        (paramId) => !paramById.has(paramId),
      );

      if (findTempalteParams) {
        throw new NotFoundException('A template parameter was not found.');
      }

      const someTemplateParamsId = options.templates.some((item) =>
        item.params.some((param) => {
          return paramById.get(param.templateParamId) !== item.templateId;
        }),
      );

      if (someTemplateParamsId) {
        throw new ForbiddenException(
          'Template parameters must belong to their selected template.',
        );
      }
    }
  }

  private normalizeTemplateWeights(
    templates: AssignmentTemplateDto[],
  ): number[] {
    if (templates.length === 0) return [];

    this.assertWeightsInRange(templates);

    const cents = templates.map((t) =>
      t.weight != null ? this.toCents(t.weight) : null,
    );

    if (cents.every((c) => c === null)) {
      return this.splitEvenlyAcross(templates.length);
    }

    const { explicitIndices, missingIndices } = this.partitionByPresence(cents);

    if (missingIndices.length === 0) {
      return this.assertSumIsExactly100(cents);
    }

    return this.distributeRemainder(cents, explicitIndices, missingIndices);
  }

  /** Converts a decimal weight (e.g. 33.33) to its cent representation (e.g. 3333). */
  private toCents(weight: number): number {
    return Math.round(weight * 100);
  }

  /** Formats a cent value as a human-readable percent string without trailing zeros (e.g. 9999 → "99.99", 10000 → "100"). */
  private formatPercentForError(totalCents: number): string {
    return (totalCents / 100).toFixed(2).replace(/\.?0+$/, '') || '0';
  }

  /** Validates that every explicit weight is within [0, 100]. */
  private assertWeightsInRange(templates: AssignmentTemplateDto[]): void {
    for (const t of templates) {
      if (t.weight != null && (t.weight < 0 || t.weight > 100)) {
        throw new BadRequestException(
          `Template weight must be between 0 and 100, got ${t.weight}`,
        );
      }
    }
  }

  /**
   * Partitions the cents array into indices that have explicit values and those that are null.
   * Indices with explicit values may also include zero (weight = 0).
   */
  private partitionByPresence(cents: (number | null)[]): {
    explicitIndices: number[];
    missingIndices: number[];
  } {
    const explicitIndices: number[] = [];
    const missingIndices: number[] = [];
    for (let i = 0; i < cents.length; i++) {
      (cents[i] !== null ? explicitIndices : missingIndices).push(i);
    }
    return { explicitIndices, missingIndices };
  }

  /**
   * Case A — All weights missing. Splits 100% evenly across N templates,
   * using Math.floor and concentrating the rounding residual on the last one.
   */
  private splitEvenlyAcross(n: number): number[] {
    const base = Math.floor(10000 / n);
    const result = new Array<number>(n).fill(base);
    result[n - 1] += 10000 - base * n;
    return result.map((c) => c / 100);
  }

  /**
   * Case C — All weights explicit. Asserts they sum to exactly 100%,
   * otherwise throws BadRequestException with the current sum.
   */
  private assertSumIsExactly100(cents: (number | null)[]): number[] {
    const total = cents.reduce<number>((s, c) => s + (c as number), 0);
    if (total !== 10000) {
      throw new BadRequestException(
        `Template weights must sum to 100%, got ${this.formatPercentForError(total)}%`,
      );
    }
    return cents.map((c) => (c as number) / 100);
  }

  /**
   * Cases B & D — Some weights explicit, some missing.
   * Computes the remainder (10000 − sum of explicit cents), throws if negative,
   * then distributes the remainder as evenly as possible across the missing slots
   * using Math.floor and concentrating the rounding residual on the last missing slot.
   */
  private distributeRemainder(
    cents: (number | null)[],
    explicitIndices: number[],
    missingIndices: number[],
  ): number[] {
    const explicitTotal = explicitIndices.reduce<number>(
      (s, i) => s + (cents[i] as number),
      0,
    );
    const remainder = 10000 - explicitTotal;
    if (remainder < 0) {
      throw new BadRequestException(
        `Template weights must sum to 100%, got ${this.formatPercentForError(explicitTotal)}%`,
      );
    }
    const nMissing = missingIndices.length;
    const base = Math.floor(remainder / nMissing);
    for (let k = 0; k < nMissing; k++) {
      cents[missingIndices[k]] = base;
    }
    const lastIdx = missingIndices[nMissing - 1];
    cents[lastIdx] = (cents[lastIdx] as number) + (remainder - base * nMissing);
    return cents.map((c) => (c as number) / 100);
  }

  private async readLegacyBoilerplateFileContent(
    boilerplateFilePath?: string,
  ): Promise<string> {
    if (!boilerplateFilePath) return '';

    try {
      const absolutePath = path.resolve(
        process.cwd(),
        'assignments-upload',
        boilerplateFilePath,
      );
      return await fs.readFile(absolutePath, 'utf-8');
    } catch {
      return '';
    }
  }

  private async resolveStoredBoilerplateContent(
    assignment: Pick<Assignment, 'boilerplateContent' | 'boilerplateFilePath'>,
  ): Promise<string> {
    if (typeof assignment.boilerplateContent === 'string') {
      return assignment.boilerplateContent;
    }

    return this.readLegacyBoilerplateFileContent(
      assignment.boilerplateFilePath,
    );
  }

  private resolvePayloadBoilerplateContent(payload: {
    boilerplateContent?: unknown;
    boilerplate?: unknown;
    validationScript?: unknown;
  }): string | undefined {
    if (typeof payload.boilerplateContent === 'string') {
      return payload.boilerplateContent;
    }

    if (typeof payload.boilerplate === 'string') {
      return payload.boilerplate;
    }

    if (typeof payload.validationScript === 'string') {
      return payload.validationScript;
    }

    return undefined;
  }

  private parseOptionalDate(
    value: string | null | undefined,
  ): Date | null | undefined {
    if (value === undefined) return undefined;

    if (value === null) return null;

    return new Date(value);
  }

  private assertValidDateRange(
    startDate: Date | null | undefined,
    dueDate: Date | null | undefined,
  ): void {
    if (startDate && dueDate && startDate > dueDate) {
      throw new BadRequestException('startDate must not be after dueDate');
    }
  }

  private async attachBoilerplate(assignment: Assignment) {
    assignment.workerType = canonicalWorkerType(assignment.workerType);
    const boilerplateContent =
      await this.resolveStoredBoilerplateContent(assignment);

    return {
      ...assignment,
      // DB source of truth
      boilerplateContent,
      // Preferred name
      boilerplate: boilerplateContent,
      // Backward compatible alias for older frontends
      validationScript: boilerplateContent,
    };
  }

  private async presentAssignments(
    assignments: Assignment[],
    manager?: EntityManager,
  ): Promise<Assignment[]> {
    const withBoilerplate = await Promise.all(
      assignments.map((assignment) => this.attachBoilerplate(assignment)),
    );

    return this.assignmentAlertService.decorateAssignments(
      withBoilerplate,
      manager,
    );
  }

  private normalizeDependencies(dependencies: string | undefined): string {
    try {
      return mergeDependencies(splitDependencies(dependencies)).join(", ");
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  async create(
    createAssignmentDto: CreateAssignmentDto,
    manager?: EntityManager,
  ) {
    const assignmentRepo = manager
      ? manager.getRepository(Assignment)
      : this.assignmentRepository;
    const assignmentTemplateRepo = manager
      ? manager.getRepository(AssignmentTemplate)
      : this.assignmentTemplateRepository;
    const assignmentParamRepo = manager
      ? manager.getRepository(AssignmentParam)
      : this.assignmentParamsRepository;
    const templateParamRepo = manager
      ? manager.getRepository(TemplateParam)
      : this.templateParamRepository;
    const templateRepo = manager
      ? manager.getRepository(Template)
      : this.templateRepository;

    const {
      templates,
      boilerplateContent,
      boilerplate,
      validationScript,
      startDate: startDateValue,
      dueDate: dueDateValue,
      alertPolicy: requestedAlertPolicy,
      ...assignmentData
    } = createAssignmentDto;

    const alertPolicy = requestedAlertPolicy ?? DEFAULT_ASSIGNMENT_ALERT_POLICY;

    const startDate = this.parseOptionalDate(startDateValue) ?? null;
    const dueDate = this.parseOptionalDate(dueDateValue) ?? null;
    this.assertValidDateRange(startDate, dueDate);

    const classExists = await this.classservice.findOne(
      createAssignmentDto.classId,
    );

    if (!classExists) {
      throw new NotFoundException(
        `Class with id ${createAssignmentDto.classId} not found`,
      );
    }
    const discipline = await this.classAccess.assertTeacherAssignment(createAssignmentDto.classId);
    const activityModuleId = createAssignmentDto.activityModuleId ?? 'eevee';
    assertClassActivityModule(discipline, activityModuleId);
    if (createAssignmentDto.allowedExperiences && (createAssignmentDto.allowedExperiences.length !== 1 || createAssignmentDto.allowedExperiences[0] !== activityModuleId))
      throw new BadRequestException('Cada atividade pertence a um único módulo.');
    if (activityModuleId !== 'eevee') {
      const module = findEnabledPlatformModule(activityModuleId, process.env.PLATFORM_MODULES_ENABLED, process.env.PLATFORM_MODULE_DEFINITIONS_JSON);
      if (module?.taskType !== 'project') throw new BadRequestException('Este módulo não está habilitado para criar projetos.');
    }

    const user = this.requestContextService.getUser();

    const resolvedBoilerplateContent = this.resolvePayloadBoilerplateContent({
      boilerplateContent,
      boilerplate,
      validationScript,
    });

    const newAssignment = await assignmentRepo.save({
      classId: assignmentData.classId,
      title: assignmentData.title,
      description: assignmentData.description,
      dependencies: this.normalizeDependencies(assignmentData.dependencies),
      maxAttempts: assignmentData.maxAttempts,
      allowedExperiences: [activityModuleId],
      activityModuleId,
      startDate,
      dueDate,
      allowCopyPaste: assignmentData.allowCopyPaste ?? false,
      suspensionAlertLimit: alertPolicy.suspensionAlertLimit,
      typingCharactersPerSecondLimit:
        alertPolicy.typingCharactersPerSecondLimit,
      alertPolicyVersion: 1,
      workerType: assignmentData.workerType,
      executionMode: assignmentData.executionMode,
      initSqlScript: assignmentData.initSqlScript,
      boilerplateContent: resolvedBoilerplateContent,
      allowProjectImport: assignmentData.allowProjectImport ?? false,
      createdById: user?.userId,
    });

    if (templates && templates.length > 0) {
      await this.assertTemplatesCompatibleWithWorkerType({
        templates,
        workerType: assignmentData.workerType,
        classId: assignmentData.classId,
        templateRepo,
        templateParamRepo,
      });

      const weights = this.normalizeTemplateWeights(templates);

      const assignmentTemplateEntities = templates.map((template, i) => ({
        assignmentId: newAssignment.id,
        templateId: template.templateId,
        weight: weights[i],
      }));

      const assignmentParamsEntities = templates.flatMap((template) =>
        template.params.map((param) => ({
          assignmentId: newAssignment.id,
          templateParamsId: param.templateParamId,
          value: param.value,
        })),
      );

      await assignmentTemplateRepo.save(assignmentTemplateEntities);
      await assignmentParamRepo.save(assignmentParamsEntities);
    }

    await this.assignmentAlertService.replaceRules(
      newAssignment.id,
      alertPolicy.punitiveTypes,
      manager,
    );

    return (await this.presentAssignments([newAssignment], manager))[0];
  }

  async findAllUserAssignments() {
    const user = this.requestContextService.getUser();

    if (user.role === UserRole.ADMIN) {
      return this.findAllForAdminMe();
    }

    const now = new Date();
    const query = this.assignmentRepository
      .createQueryBuilder('assignment')
      .innerJoin('assignment.class', 'class')
      .andWhere("assignment.activityModuleId = 'eevee'")
      .leftJoinAndSelect(
        'assignment.assignmentAttempts',
        'assignmentAttempts',
        'assignmentAttempts.userId = :userId',
        { userId: user.userId },
      );

    query
      .leftJoinAndSelect(
        'assignment.examAssignment',
        'visibilityExamAssignment',
      )
      .leftJoinAndSelect('visibilityExamAssignment.exam', 'visibilityExam')
      .andWhere(
        '(assignment.startDate IS NULL OR assignment.startDate <= :assignmentNow)',
        { assignmentNow: now },
      )
      .andWhere(
        '(visibilityExamAssignment.id IS NULL OR (visibilityExam.startDate IS NOT NULL AND visibilityExam.startDate <= :examNow))',
        { examNow: now },
      );

    if (user.role === UserRole.TEACHER) {
      query.andWhere('class.teacherId = :userId', { userId: user.userId });
    } else {
      query.innerJoin(
        'class.userClasses',
        'userClasses',
        'userClasses.userId = :userId',
        { userId: user.userId },
      );
    }

    const assignments = await query.getMany();

    this.logger.debug(assignments, 'Assignments fetched for user');

    return this.presentAssignments(assignments);
  }

  private findAllForAdminMe() {
    return this.assignmentRepository
      .find({
        relationLoadStrategy: 'query',
        relations: ['assignmentAttempts', 'class', 'class.userClasses'],
        where: { activityModuleId: 'eevee' },
      })
      .then((assignments) => this.presentAssignments(assignments));
  }

  async findOptions(classId?: number) {
    const user = this.requestContextService.getUser();
    if (user.role === UserRole.STUDENT) return [];
    if (classId) await this.classAccess.assertTeacherAssignment(classId);
    return this.assignmentRepository.find({
      select: {
        id: true,
        title: true,
        classId: true,
      },
      ...(classId
        ? { where: { classId, activityModuleId: 'eevee' } }
        : user.role === UserRole.TEACHER
          ? { where: { class: { teacherId: user.userId }, activityModuleId: 'eevee' } }
          : { where: { activityModuleId: 'eevee' } }),
      order: {
        id: 'ASC',
        title: 'ASC',
      },
    });
  }

  async findAllPaginated(
    query: ListAssignmentsQueryDto,
  ): Promise<PaginatedResult<AssignmentListItem>> {
    const { page, pageSize, skip } = buildPaginationParams(query);
    const currentUser = this.requestContextService.getUser();
    if (currentUser.role === UserRole.STUDENT)
      throw new NotFoundException('Assignment not found');

    const qb = this.assignmentRepository
      .createQueryBuilder('assignment')
      .andWhere("assignment.activityModuleId = 'eevee'");

    if (currentUser.role === UserRole.ADMIN) qb.withDeleted();

    qb.select([
        'assignment.id',
        'assignment.title',
        'assignment.description',
        'assignment.workerType',
        'assignment.startDate',
        'assignment.dueDate',
        'class.name'
      ])
      .leftJoin('assignment.class', 'class')
      .orderBy('assignment.id', 'DESC');

    if (currentUser.role === UserRole.TEACHER)
      qb.andWhere('class.teacherId = :teacherId', {
        teacherId: currentUser.userId,
      });

    if (query.classId) {
      qb.andWhere('assignment.classId = :classId', {
        classId: query.classId,
      });
    }

    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        new Brackets((expr) => {
          expr
            .where('LOWER(assignment.title) LIKE LOWER(:search)', {
              search: `%${search}%`,
            })
            .orWhere('LOWER(class.name) LIKE LOWER(:search)', {
              search: `%${search}%`,
            })
            .orWhere(
              'LOWER(CAST(assignment.workerType AS TEXT)) LIKE LOWER(:search)',
              {
                search: `%${search}%`,
              },
            );
        }),
      );
    }

    const [rows, total] = await qb
      .clone()
      .skip(skip)
      .take(pageSize)
      .getManyAndCount();
    const data: AssignmentListItem[] = rows.map((assignment) => ({
      id: assignment.id,
      title: assignment.title,
      description: assignment.description,
      workerType: assignment.workerType,
      startDate: assignment.startDate,
      dueDate: assignment.dueDate,
      class: { name: assignment.class.name }
    }));

    return { data, meta: buildPaginationMeta(total, page, pageSize) };
  }

  async findAssignmentsByClass(classId: number, includeModules = false): Promise<ClassAssignmentSummaryDto[]> {
    const user = this.requestContextService.getUser();

    await this.classAccess.assertClassAccess(classId);

    const assignments = await this.findAssignmentSummaries(classId, user, includeModules);

    return assignments.map((assignment) => this.toAssignmentSummaryDto(assignment, user.role));
  }

  private async findAssignmentSummaries(classId: number, user: ClassAssignmentSummaryUser, includeModules = false): Promise<ClassAssignmentSummaryRow[]> {
    const query = this.assignmentRepository
      .createQueryBuilder('a')
      .select([
        'a.id AS assignment_id',
        'a.title AS title',
        'a.description AS description',
        'a.startDate AS start_date',
        'a.dueDate AS due_date',
        'a.answerKeyId AS answer_key_id',
        'a.answerKeyVisible AS answer_key_visible',
        'a.suspensionAlertLimit AS suspension_alert_limit',
        'last.assignment_id AS last_attempt_assignment_id',
        'last.status AS last_attempt_status',
        'last.score AS last_attempt_score',
        'last.is_acceptable AS last_attempt_is_acceptable'
      ])
      .leftJoin('a.examAssignment', 'exam')
      .leftJoin(
        (qb) =>
          qb
            .select([
              't.assignmentId AS assignment_id',
              't.status AS status',
              't.score AS score',
              't.isAcceptable AS is_acceptable'
            ])
            .from(Attempt, 't')
            .innerJoin(Assignment, 'related', 'related.id = t.assignmentId')
            .where('t.userId = :userId AND related.classId = :classId')
            .distinctOn(['t.assignmentId'])
            .orderBy('t.assignmentId', 'ASC')
            .addOrderBy('t.attempt', 'DESC')
            .addOrderBy('t.id', 'DESC'),
        'last',
        'last.assignment_id = a.id'
      )
      .where('a.classId = :classId AND exam.id IS NULL')
      .setParameters({
        classId,
        userId: user.userId,
        completedStatus: AttemptStatus.COMPLETED
      });

    const acceptedAttempt = query
      .subQuery()
      .select('1')
      .from(Attempt, 't')
      .where('t.assignmentId = a.id')
      .andWhere('t.userId = :userId')
      .andWhere('t.isAcceptable = TRUE')
      .andWhere('t.status = :completedStatus')
      .getQuery();

    query.addSelect(`EXISTS ${acceptedAttempt}`, 'has_accepted_attempt');

    if (user.role !== UserRole.ADMIN) {
      query.addSelect(
        (qb) =>
          qb
            .select('COUNT(alert.id)')
            .from(AssignmentUserAlert, 'alert')
            .where('alert.assignmentId = a.id')
            .andWhere('alert.userId = :userId')
            .andWhere('alert.deletedAt IS NULL'),
        'active_alert_count'
      );
    }

    if (user.role === UserRole.STUDENT) {
      query.andWhere('(a.startDate IS NULL OR a.startDate <= :now)', { now: new Date() });
    }

    if (!includeModules) query.andWhere("a.activityModuleId = 'eevee'");

    return query.getRawMany<ClassAssignmentSummaryRow>();
  }

  private toAssignmentSummaryDto(row: ClassAssignmentSummaryRow, role: UserRole): ClassAssignmentSummaryDto {
    const lastAttempt = row.last_attempt_assignment_id == null
        ? null
        : {
            status: row.last_attempt_status!,
            score: Number(row.last_attempt_score),
            isAcceptable: Boolean(row.last_attempt_is_acceptable)
          }

    const assignment: ClassAssignmentSummaryDto = {
      id: Number(row.assignment_id),
      title: row.title,
      description: row.description,
      startDate: row.start_date,
      dueDate: row.due_date,
      answerKeyId: row.answer_key_id == null ? null : Number(row.answer_key_id),
      answerKeyVisible: Boolean(row.answer_key_visible),
      lastAttempt,
      hasAcceptedAttempt: row.has_accepted_attempt === true
    };

    if (role !== UserRole.ADMIN) {
      assignment.currentUserAlertStatus = {
        suspended: Number(row.active_alert_count ?? 0) >= Number(row.suspension_alert_limit)
      };
    }

    return assignment;
  }

  private createAssignmentDetailsQuery(id: number) {
    return this.assignmentRepository
      .createQueryBuilder('assignment')
      .leftJoinAndSelect('assignment.class', 'class')
      .setFindOptions({
        relationLoadStrategy: 'query',
        relations: [
          'assignmentParams',
          'assignmentTemplates.template.templateParams',
        ],
      })
      .where('assignment.id = :id', { id });
  }

  async findOne(id: number, includeAttempts = true) {
    await this.classAccess.assertAssignmentAccess(id);
    await this.assignmentAlertService.assertCurrentUserNotSuspended(id);
    const user = this.requestContextService.getUser();
    const now = new Date();

    const query = this.createAssignmentDetailsQuery(id)
      .leftJoinAndSelect('assignment.examAssignment', 'detailsExamAssignment')
      .leftJoinAndSelect('detailsExamAssignment.exam', 'detailsExam');

    if (user.role !== UserRole.ADMIN && user.role !== UserRole.TEACHER) {
      query
        .innerJoinAndSelect(
          'class.userClasses',
          'userClasses',
          'userClasses.userId = :userId',
          { userId: user.userId },
        )
        .andWhere(
          '(assignment.startDate IS NULL OR assignment.startDate <= :assignmentNow)',
          { assignmentNow: now },
        )
        .andWhere(
          '(detailsExamAssignment.id IS NULL OR (detailsExam.startDate IS NOT NULL AND detailsExam.startDate <= :examNow))',
          { examNow: now },
        );
    }

    const response = await query.getOne();
    if (!response) {
      throw new NotFoundException('Assignment not found');
    }

    // The class is joined already, so TypeORM does not hydrate its nested
    // query-loaded memberships. Load staff memberships separately, preserving
    // the response without multiplying them by attempts or template parameters.
    if (includeAttempts && response.class &&
        (user.role === UserRole.ADMIN || user.role === UserRole.TEACHER)) {
      response.class.userClasses = await this.dataSource.getRepository(UserClass).find({
        where: {classId: response.classId},
        order: {id: 'ASC'},
      });
    }

    if (includeAttempts) {
      response.assignmentAttempts = await this.attemptRepository.find({
        where: {
          assignmentId: id,
          ...(user.role === UserRole.STUDENT ? { userId: user.userId } : {}),
        },
        order: { createdAt: 'DESC' },
      });
    }
    return (await this.presentAssignments([response]))[0];
  }

  async findOneForExecution(id: number) {
    await this.classAccess.assertAssignmentAccess(id);
    const assignment = await this.createAssignmentDetailsQuery(id).getOne();

    if (!assignment) {
      return null;
    }

    return await this.attachBoilerplate(assignment);
  }

  async assertSubmissionOpen(assignmentId: number): Promise<void> {
    const user = this.requestContextService.getUser();
    if (user?.role === UserRole.ADMIN) return;

    const window = await this.assignmentRepository
      .createQueryBuilder('assignment')
      .leftJoin('assignment.examAssignment', 'submissionExamAssignment')
      .leftJoin('submissionExamAssignment.exam', 'submissionExam')
      .select('assignment.dueDate', 'assignmentDueDate')
      .addSelect('submissionExam.dueDate', 'examDueDate')
      .where('assignment.id = :assignmentId', { assignmentId })
      .getRawOne<{
        assignmentDueDate: Date | string | null;
        examDueDate: Date | string | null;
      }>();

    if (!window) {
      throw new NotFoundException('Assignment not found');
    }

    const now = new Date();
    const deadlines = [window.assignmentDueDate, window.examDueDate]
      .filter((value): value is Date | string => value != null)
      .map((value) => new Date(value));

    if (deadlines.some((deadline) => now > deadline)) {
      throw new UnprocessableEntityException(
        'Prazo de entrega da tarefa encerrado.',
      );
    }
  }

  async update(id: number, updateAssignmentDto: UpdateAssignmentDto, manager?: EntityManager) {
    const assignmentRepo = manager?.getRepository(Assignment) ?? this.assignmentRepository;
    const assignmentTemplateRepo = manager?.getRepository(AssignmentTemplate) ?? this.assignmentTemplateRepository;
    const assignmentParamRepo = manager?.getRepository(AssignmentParam) ?? this.assignmentParamsRepository;
    const templateParamRepo = manager?.getRepository(TemplateParam) ?? this.templateParamRepository;
    const {
      templates,
      boilerplateContent,
      boilerplate,
      validationScript,
      startDate: startDateValue,
      dueDate: dueDateValue,
      alertPolicy,
      ...assignmentDataToUpdate
    } = updateAssignmentDto;

    const assignment = await this.classAccess.assertAssignmentAccess(id, true);

    if (!assignment) {
      throw new NotFoundException('Tarefa não encontrada');
    }

    if (updateAssignmentDto.activityModuleId !== undefined && updateAssignmentDto.activityModuleId !== (assignment.activityModuleId ?? 'eevee'))
      throw new BadRequestException('O tipo de uma atividade existente não pode ser alterado.');
    assertClassActivityModule(await this.classAccess.assertTeacherAssignment(assignment.classId), assignment.activityModuleId ?? 'eevee');
    if (updateAssignmentDto.allowedExperiences && (updateAssignmentDto.allowedExperiences.length !== 1 || updateAssignmentDto.allowedExperiences[0] !== (assignment.activityModuleId ?? 'eevee')))
      throw new BadRequestException('Cada atividade pertence a um único módulo.');
    const parsedStartDate = this.parseOptionalDate(startDateValue);
    const parsedDueDate = this.parseOptionalDate(dueDateValue);

    const effectiveStartDate =
      parsedStartDate !== undefined ? parsedStartDate : assignment.startDate;
    const effectiveDueDate =
      parsedDueDate !== undefined ? parsedDueDate : assignment.dueDate;

    this.assertValidDateRange(effectiveStartDate, effectiveDueDate);

    const dataToUpdate: Partial<Assignment> = {
      ...assignmentDataToUpdate,
    };
    if (
      dataToUpdate.classId !== undefined &&
      dataToUpdate.classId !== assignment.classId
    ) {
      throw new ForbiddenException(
        'An assignment cannot be moved to another class.',
      );
    }
    delete dataToUpdate.classId;
    if (parsedStartDate !== undefined) {
      dataToUpdate.startDate = parsedStartDate;
    }
    if (parsedDueDate !== undefined) {
      dataToUpdate.dueDate = parsedDueDate;
    }
    if (alertPolicy) {
      dataToUpdate.suspensionAlertLimit = alertPolicy.suspensionAlertLimit;

      dataToUpdate.typingCharactersPerSecondLimit =
        alertPolicy.typingCharactersPerSecondLimit;

      dataToUpdate.alertPolicyVersion =
        (assignment.alertPolicyVersion ?? 1) + 1;
    }

    const resolvedBoilerplateContent = this.resolvePayloadBoilerplateContent({
      boilerplateContent,
      boilerplate,
      validationScript,
    });

    if (typeof resolvedBoilerplateContent === 'string') {
      await assignmentRepo.update(assignment.id, {
        boilerplateContent: resolvedBoilerplateContent,
      });

      assignment.boilerplateContent = resolvedBoilerplateContent;
    }

    if (updateAssignmentDto.dependencies !== undefined || updateAssignmentDto.workerType !== undefined) {

      const d = updateAssignmentDto.dependencies ?? assignment.dependencies

      dataToUpdate.dependencies = this.normalizeDependencies(d);

    }

    if (Object.keys(dataToUpdate).length > 0)
      await assignmentRepo.update(id, dataToUpdate);

    if (alertPolicy) {
      await this.assignmentAlertService.replaceRules(
        id,
        alertPolicy.punitiveTypes,
      );
    }

    if (
      updateAssignmentDto.templates !== undefined
    ) {
      const effectiveWorkerType =
        dataToUpdate.workerType ?? assignment.workerType;

      await this.assertTemplatesCompatibleWithWorkerType({
        templates: updateAssignmentDto.templates,
        workerType: effectiveWorkerType,
        classId: assignment.classId,
        templateParamRepo,
        templateRepo: manager?.getRepository(Template) ?? this.templateRepository,
      });

      const weights = this.normalizeTemplateWeights(
        updateAssignmentDto.templates,
      );

      await assignmentTemplateRepo.delete({ assignmentId: id });
      await assignmentParamRepo.delete({ assignmentId: id });

      const assignmentTemplateEntities = updateAssignmentDto.templates.map(
        (template, i) => ({
          assignmentId: id,
          templateId: template.templateId,
          weight: weights[i],
        }),
      );

      const assignmentParamsEntities = updateAssignmentDto.templates.flatMap(
        (template) =>
          template.params.map((param) => ({
            assignmentId: id,
            templateParamsId: param.templateParamId,
            value: param.value,
          })),
      );
      await assignmentTemplateRepo.save(assignmentTemplateEntities);
      await assignmentParamRepo.save(assignmentParamsEntities);
    }

    const updated = await assignmentRepo.findOne({ where: { id } });
    if (!updated) return updated;
    return (await this.presentAssignments([updated], manager))[0];
  }

  async remove(id: number) {
    const assignmentExists = await this.classAccess.assertAssignmentAccess(
      id,
      true,
    );

    if (!assignmentExists)
      throw new NotFoundException('Assignment não encontrado!');

    const attemptCount = await this.attemptRepository.count({
      where: { assignmentId: id },
    });
    if (attemptCount > 0) {
      throw new ConflictException(
        'Não é possível excluir esta tarefa porque existem tentativas de estudantes registradas.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      await manager.delete(AssignmentTemplate, { assignmentId: id });
      await manager.delete(AssignmentParam, { assignmentId: id });
      return manager.delete(Assignment, { id });
    });
  }

  async findImportSources(destinationAssignmentId: number) {
    const destination = await this.findOne(destinationAssignmentId);
    this.assertProjectImportAllowed(destination);

    const user = this.requestContextService.getUser();

    const rows = await this.assignmentRepository
      .createQueryBuilder('source')
      .innerJoin(
        'source.assignmentAttempts',
        'attempt',
        'attempt.userId = :userId AND (attempt.receivedWork IS NOT NULL OR attempt.sourceSnapshotId IS NOT NULL)',
        { userId: user.userId },
      )
      .select('source.id', 'id')
      .addSelect('source.title', 'title')
      .addSelect('MAX(attempt.createdAt)', 'submittedAt')
      .where('source.classId = :classId', { classId: destination.classId })
      .andWhere('source.workerType = :workerType', {
        workerType: destination.workerType,
      })
      .andWhere('source.id != :destinationAssignmentId', {
        destinationAssignmentId,
      })
      .groupBy('source.id')
      .addGroupBy('source.title')
      .orderBy('LOWER(source.title)', 'ASC')
      .addOrderBy('source.id', 'ASC')
      .getRawMany<{ id: string; title: string; submittedAt: Date }>();

    return rows.map((row) => ({
      id: Number(row.id),
      title: row.title,
      submittedAt: row.submittedAt,
    }));
  }

  async findImportSource(
    destinationAssignmentId: number,
    sourceAssignmentId: number,
  ) {
    const destination = await this.findOne(destinationAssignmentId);
    this.assertProjectImportAllowed(destination);

    if (sourceAssignmentId === destinationAssignmentId)
      throw new BadRequestException(
        'The destination assignment cannot be used as an import source.',
      );

    const source = await this.assignmentRepository.findOne({
      where: { id: sourceAssignmentId },
      select: {
        id: true,
        title: true,
        classId: true,
        workerType: true,
      },
    });

    if (!source) throw new NotFoundException('Import source not found');

    if (
      source.classId !== destination.classId ||
      source.workerType !== destination.workerType
    )
      throw new BadRequestException(
        'The selected assignment does not have a compatible workspace.',
      );

    const user = this.requestContextService.getUser();
    const attempt = await this.attemptRepository.findOne({
      where: [
        { assignmentId: sourceAssignmentId, userId: user.userId, receivedWork: Not(IsNull()) },
        { assignmentId: sourceAssignmentId, userId: user.userId, sourceSnapshotId: Not(IsNull()) },
      ],
      order: { attempt: 'DESC' }
    })

    if (!attempt) throw new NotFoundException('Submitted project not found');
    const files = await readAttemptSource(attempt);
    if (!files) throw new NotFoundException('Submitted project not found');

    return {
      id: source.id,
      title: source.title,
      submittedAt: attempt.createdAt,
      files,
    };
  }

  private assertProjectImportAllowed(assignment: Assignment): void {
    if (!assignment.allowProjectImport)
      throw new ForbiddenException(
        'Project import is not allowed for this assignment.',
      );
  }

  async getAssignmentTemplates(assignment: Assignment) {
    return assignment.assignmentTemplates.map(
      (templateRelation) => templateRelation.template.content ?? '',
    );
  }
}
