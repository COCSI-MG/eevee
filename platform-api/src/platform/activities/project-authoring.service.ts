import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  decodeStarterFiles,
  validateSourceFiles,
} from '@cocsi-mg/eevee-learning-workspace';
import { AssignmentService } from 'src/assignment/assignment.service';
import { ClassAccessService } from 'src/auth/class-access.service';
import { RequestContextService } from 'src/request-context/request-context.service';
import { Template } from 'src/template/entities/template.entity';
import { WorkerType } from 'src/worker/enum/worker-type.enum';
import { AssignmentExecutionMode } from 'src/assignment/enums/assignment-execution-mode.enum';
import { CreateAssignmentDto } from 'src/assignment/dto/create-assignment.dto';
import { assertClassActivityModule } from '../modules/class-activity-modules';
import { findEnabledPlatformModule } from '../modules/module-registry';

const profiles = {
  python: { worker: WorkerType.PYTHON_DEFAULT, file: 'main.py' },
  node: { worker: WorkerType.NODE_DEFAULT, file: 'index.ts' },
  react: { worker: WorkerType.NODE_REACTJS_CYPRESS, file: 'src/App.tsx' },
};
const id = (value: unknown) => {
  const parsed = Number(value);
  if (!/^[1-9][0-9]*$/.test(String(value)) || !Number.isSafeInteger(parsed))
    throw new BadRequestException('Disciplina ou atividade inválida.');
  return parsed;
};

/** Standard project contract. The owning module supplies the form, never an EEVEE viewer toggle. */
@Injectable()
export class ProjectAuthoringService {
  constructor(
    private readonly config: ConfigService,
    private readonly db: DataSource,
    private readonly access: ClassAccessService,
    private readonly request: RequestContextService,
    private readonly assignments: AssignmentService,
  ) {}

  private module(moduleId: string) {
    const actor = this.request.getUser();
    if (!actor || !['professor', 'admin'].includes(actor.role))
      throw new ForbiddenException();
    const module = findEnabledPlatformModule(
      moduleId,
      this.config.get('PLATFORM_MODULES_ENABLED'),
      this.config.get('PLATFORM_MODULE_DEFINITIONS_JSON'),
    );
    if (module?.taskType !== 'project')
      throw new NotFoundException('Tipo de atividade indisponível.');
    return module;
  }
  private async discipline(moduleId: string, classId: unknown) {
    const course = await this.access.assertTeacherAssignment(id(classId));
    assertClassActivityModule(course, moduleId);
    return course;
  }
  async classes(moduleId: string) {
    this.module(moduleId);
    const actor = this.request.getUser();
    return {
      role: actor.role,
      classes: await this.db.query(
        `SELECT id,name FROM class WHERE "deletedAt" IS NULL AND ($2='admin' OR "teacherId"=$1) AND "activityModules" ? $3 ORDER BY name,id`,
        [actor.userId, actor.role, moduleId],
      ),
    };
  }
  async context(moduleId: string, assignmentId: unknown) {
    this.module(moduleId);
    const assignment = await this.assignments.findOne(id(assignmentId), false);
    if (!assignment || assignment.activityModuleId !== moduleId)
      throw new NotFoundException();
    await this.discipline(moduleId, assignment.classId);
    const runtime = Object.entries(profiles).find(
      ([, profile]) => profile.worker === assignment.workerType,
    )?.[0];
    if (!runtime)
      throw new BadRequestException(
        'Este projeto usa um ambiente não suportado por este formulário.',
      );
    const relations = assignment.assignmentTemplates ?? [];
    if (relations.length > 1 || assignment.assignmentParams?.length)
      throw new BadRequestException(
        'Esta atividade usa uma avaliação com vários templates. Preserve os templates existentes ao migrá-la.',
      );
    return {
      id: assignment.id,
      classId: assignment.classId,
      title: assignment.title,
      description: assignment.description,
      runtime,
      files: decodeStarterFiles(
        assignment.boilerplateContent ?? '',
        profiles[runtime].file,
      ),
      grading: assignment.executionMode === 'adhoc' ? 'practice' : 'tests',
      testCode: relations[0]?.template?.content ?? '',
      dependencies: assignment.dependencies,
      maxAttempts: assignment.maxAttempts,
      startDate: assignment.startDate,
      dueDate: assignment.dueDate,
    };
  }
  async save(moduleId: string, body: any) {
    this.module(moduleId);
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) =>
          ![
            'id',
            'classId',
            'title',
            'description',
            'runtime',
            'files',
            'grading',
            'testCode',
            'dependencies',
            'maxAttempts',
            'startDate',
            'dueDate',
          ].includes(key),
      )
    )
      throw new BadRequestException('Configuração de projeto inválida.');
    const course = await this.discipline(moduleId, body.classId);
    const profile = Object.prototype.hasOwnProperty.call(profiles, body.runtime)
      ? profiles[body.runtime as keyof typeof profiles]
      : undefined;
    if (!profile || !['practice', 'tests'].includes(body.grading))
      throw new BadRequestException(
        'Selecione o ambiente e o tipo de avaliação.',
      );
    for (const [key, limit] of [
      ['title', 160],
      ['description', 20000],
      ['testCode', 100000],
      ['dependencies', 10000],
    ] as const)
      if (
        typeof body[key] !== 'string' ||
        body[key].length > limit ||
        (key === 'title' && !body[key].trim())
      )
        throw new BadRequestException(`Revise o campo ${key}.`);
    if (body.grading === 'tests' && !body.testCode.trim())
      throw new BadRequestException('Informe os testes da avaliação.');
    if (
      !Number.isSafeInteger(body.maxAttempts) ||
      body.maxAttempts < 1 ||
      body.maxAttempts > 1000
    )
      throw new BadRequestException('Número de tentativas inválido.');
    let files: Record<string, string>;
    try {
      files = validateSourceFiles(body.files);
      if (!Object.keys(files).length) throw Error();
    } catch {
      throw new BadRequestException('Revise os arquivos iniciais do projeto.');
    }
    let previous: Awaited<ReturnType<AssignmentService['findOne']>> | undefined;
    if (body.id !== undefined) {
      previous = await this.assignments.findOne(id(body.id), false);
      if (
        !previous ||
        previous.classId !== course.id ||
        previous.activityModuleId !== moduleId
      )
        throw new NotFoundException();
      if (previous.workerType !== profile.worker)
        throw new BadRequestException(
          'Crie outra atividade para usar um ambiente diferente.',
        );
      if (
        previous.assignmentTemplates?.length > 1 ||
        previous.assignmentParams?.length
      )
        throw new BadRequestException(
          'Esta avaliação precisa preservar seus templates existentes.',
        );
    }
    const payload: CreateAssignmentDto = {
      classId: course.id,
      activityModuleId: moduleId,
      title: body.title.trim(),
      description: body.description,
      workerType: profile.worker,
      boilerplateContent: JSON.stringify(files),
      dependencies: body.dependencies,
      executionMode:
        body.grading === 'tests'
          ? AssignmentExecutionMode.GRADED
          : AssignmentExecutionMode.ADHOC,
      maxAttempts: body.maxAttempts,
      startDate: body.startDate || null,
      dueDate: body.dueDate || null,
      allowedExperiences: [moduleId],
      allowCopyPaste: true,
      templates: [],
      validationScript: '',
    };
    for (const key of ['startDate', 'dueDate'])
      if (payload[key] && !Number.isFinite(Date.parse(payload[key])))
        throw new BadRequestException('Data inválida.');
    if (
      payload.startDate &&
      payload.dueDate &&
      new Date(payload.startDate) > new Date(payload.dueDate)
    )
      throw new BadRequestException('A entrega deve ser posterior ao início.');
    const result = await this.db.transaction(async (manager) => {
      if (body.grading === 'tests') {
        const old = previous?.assignmentTemplates?.[0]?.template;
        const template =
          old &&
          old.content === body.testCode &&
          old.workerType === profile.worker
            ? old
            : await manager.getRepository(Template).save({
                title: `Avaliação de ${body.title}`,
                description: 'Testes desta atividade de projeto.',
                classId: course.id,
                workerType: profile.worker,
                content: body.testCode,
                filePath: null,
                dependencies: [],
              });
        payload.templates = [
          { templateId: template.id, params: [], weight: 100 },
        ];
      }
      return previous
        ? this.assignments.update(previous.id, payload, manager)
        : this.assignments.create(payload, manager);
    });
    if (!result) throw new NotFoundException();
    return { id: result.id, classId: course.id, moduleId };
  }
}
