import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ProjectAuthoringService } from './project-authoring.service';
import { WorkerType } from 'src/worker/enum/worker-type.enum';

function fixture() {
  const course = { id: 30, activityModules: ['ninetails'] };
  const actor = { userId: 19, role: 'professor' };
  const values = { PLATFORM_MODULES_ENABLED: 'ninetails' };
  const manager = {
    getRepository: jest.fn(() => ({
      save: jest.fn(async (data) => ({ ...data, id: 7 })),
    })),
  };
  const db = {
    transaction: jest.fn(async (callback) => callback(manager)),
    query: jest.fn(async () => []),
  };
  const assignments = {
    create: jest.fn(async () => ({ id: 97 })),
    update: jest.fn(async () => ({ id: 96 })),
    findOne: jest.fn(),
  };
  const service = new ProjectAuthoringService(
    { get: (key) => values[key] } as any,
    db as any,
    { assertTeacherAssignment: jest.fn(async () => course) } as any,
    { getUser: () => actor } as any,
    assignments as any,
  );
  const draft = {
    classId: 30,
    title: 'Projeto',
    description: 'Some enunciado',
    runtime: 'python',
    files: { 'app.py': 'print(1)', 'main.py': 'import app' },
    grading: 'tests',
    testCode: 'assert True',
    dependencies: '',
    maxAttempts: 5,
    startDate: null,
    dueDate: null,
  };
  return { service, course, actor, values, assignments, db, manager, draft };
}
describe('Module-owned project authoring', () => {
  it('saves exactly one module owner and evaluation in the same transaction', async () => {
    const f = fixture();
    expect(await f.service.save('ninetails', f.draft)).toEqual({
      id: 97,
      classId: 30,
      moduleId: 'ninetails',
    });
    expect(f.assignments.create).toHaveBeenCalledWith(
      expect.objectContaining({
        activityModuleId: 'ninetails',
        allowedExperiences: ['ninetails'],
        templates: [{ templateId: 7, params: [], weight: 100 }],
        boilerplateContent: JSON.stringify(f.draft.files),
      }),
      f.manager,
    );
  });
  it('denies student authoring before writing', async () => {
    const f = fixture();
    f.actor.role = 'aluno';
    await expect(f.service.save('ninetails', f.draft)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(f.db.transaction).not.toHaveBeenCalled();
  });
  it('denies a globally or discipline-disabled module', async () => {
    const f = fixture();
    f.course.activityModules = ['eevee'];
    await expect(f.service.save('ninetails', f.draft)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    f.course.activityModules = ['ninetails'];
    f.values.PLATFORM_MODULES_ENABLED = '';
    await expect(f.service.save('ninetails', f.draft)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(f.db.transaction).not.toHaveBeenCalled();
  });
  it('cannot reclassify a native EEVEE activity through Ninetails', async () => {
    const f = fixture();
    f.assignments.findOne.mockResolvedValue({
      id: 96,
      classId: 30,
      activityModuleId: 'eevee',
    });
    await expect(
      f.service.save('ninetails', { ...f.draft, id: 96 }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(f.db.transaction).not.toHaveBeenCalled();
  });
  it('preserves existing runtime and refuses to flatten multi-template evaluations', async () => {
    const f = fixture();
    const existing = {
      id: 96,
      classId: 30,
      activityModuleId: 'ninetails',
      workerType: WorkerType.PYTHON_DEFAULT,
      assignmentTemplates: [{}, {}],
    };
    f.assignments.findOne.mockResolvedValue(existing);
    await expect(
      f.service.save('ninetails', { ...f.draft, id: 96 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.save('ninetails', { ...f.draft, id: 96, runtime: 'node' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.transaction).not.toHaveBeenCalled();
  });
  it('rejects path escapes, unknown runtime and extra owner fields', async () => {
    const f = fixture();
    for (const change of [
      { files: { '../secret': 'x' } },
      { runtime: 'constructor' },
      { activityModuleId: 'eevee' },
    ])
      await expect(
        f.service.save('ninetails', { ...f.draft, ...change }),
      ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.transaction).not.toHaveBeenCalled();
  });
  it('practice does not create a grading template', async () => {
    const f = fixture();
    await f.service.save('ninetails', {
      ...f.draft,
      grading: 'practice',
      testCode: '',
    });
    expect(f.manager.getRepository).not.toHaveBeenCalled();
    expect(f.assignments.create).toHaveBeenCalledWith(
      expect.objectContaining({ executionMode: 'adhoc', templates: [] }),
      f.manager,
    );
  });
});
