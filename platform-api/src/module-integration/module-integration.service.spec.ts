import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { UserRole } from 'src/user/user-role';
import { ModuleIntegrationService } from './module-integration.service';

describe('ModuleIntegrationService', () => {
  const binding = {
    externalId: '550e8400-e29b-41d4-a716-446655440000',
    moduleId: 'architecture-forms',
    activityId: 44,
    revision: 2,
    status: 'published',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
  const principal: any = {
    moduleId: 'architecture-forms',
    user: { userId: 9, email: 'student@example.test', role: UserRole.STUDENT },
  };

  function service(activity: any) {
    const bindings = {
      findOne: jest.fn(async () => binding),
      find: jest.fn(async () => [binding]),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
    };
    const requests = {
      findOne: jest.fn(async (): Promise<any> => null),
      insert: jest.fn(async (_value: unknown): Promise<void> => undefined),
      update: jest.fn(async (_where: unknown, _value: unknown): Promise<void> => undefined),
      delete: jest.fn(async (_where: unknown): Promise<void> => undefined),
    };
    const activities = { findOne: jest.fn(async () => activity) };
    const learning = {
      getForActor: jest.fn(async () => activity),
      submitForActor: jest.fn(),
      submitPracticeForActor: jest.fn(),
    };
    return {
      service: new ModuleIntegrationService(
        bindings as any,
        requests as any,
        activities as any,
        learning as any,
      ),
      learning,
      requests,
    };
  }

  it('publishes only the opaque binding identifier and redacted context supplied by the platform service', async () => {
    const { service: integration } = service({
      id: 44,
      kind: 'quiz',
      title: 'Arquitetura',
      description: 'Questionário',
      practice: null,
      questions: [{ id: 'q1', prompt: 'Pergunta', choices: [] }],
      startDate: null,
      dueDate: null,
      maxAttempts: 2,
      feedbackReleased: false,
    });
    const context = await integration.context(principal, binding.externalId);
    expect(context.externalActivityId).toBe(binding.externalId);
    expect(context.content).toEqual({
      questions: [{ id: 'q1', prompt: 'Pergunta', choices: [] }],
    });
    expect(JSON.stringify(context)).not.toContain('"id":44');
  });

  it('refuses to bind a SQL practice to the architecture/forms module', async () => {
    const { service: integration } = service({
      id: 44,
      kind: 'practice',
      practice: { lab: 'sql' },
    });
    await expect(
      integration.createBinding({
        moduleId: 'architecture-forms',
        activityId: 44,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  function submission() {
    const fixture = service({ id: 44, kind: 'quiz' });
    let row: any = null;
    fixture.requests.findOne.mockImplementation(async () => row);
    fixture.requests.insert.mockImplementation(async (value: any) => {
      if (row) throw new Error('Synthetic duplicate claim');
      row = { ...value };
    });
    fixture.requests.update.mockImplementation(async (_where: any, value: any) => { Object.assign(row, value); });
    fixture.requests.delete.mockImplementation(async () => { row = null; });
    fixture.learning.submitForActor.mockResolvedValue({ id: 71, attempt: 1, createdAt: new Date('2026-01-03T00:00:00Z'), score: null });
    const submit = () => fixture.service.submitAttempt(principal, binding.externalId, { kind: 'quiz', answers: [{ questionId: 'q1', choiceId: 'a' }] }, 'synthetic-idempotency-key-001');
    return { ...fixture, submit, row: () => row };
  }

  it('retains the claim when attempt commit succeeds but storing its result fails', async () => {
    const f = submission();
    f.requests.update.mockRejectedValueOnce(new Error('Synthetic receipt persistence failure'));
    await expect(f.submit()).rejects.toThrow('Synthetic receipt persistence failure');
    expect(f.learning.submitForActor).toHaveBeenCalledTimes(1);
    expect(f.requests.delete).not.toHaveBeenCalled(); expect(f.row().result).toBeNull();
    await expect(f.submit()).rejects.toBeInstanceOf(ConflictException);
    expect(f.learning.submitForActor).toHaveBeenCalledTimes(1);
    expect(f.requests.insert).toHaveBeenCalledTimes(1);
  });

  it('returns the saved result after a lost receipt acknowledgement without creating a second attempt', async () => {
    const f = submission();
    f.requests.update.mockImplementationOnce(async (_where: any, value: any) => {
      Object.assign(f.row(), value);
      throw new Error('Synthetic lost update acknowledgement');
    });
    await expect(f.submit()).rejects.toThrow('Synthetic lost update acknowledgement');
    await expect(f.submit()).resolves.toEqual({ id: '71', attempt: 1, createdAt: '2026-01-03T00:00:00.000Z', score: null });
    expect(f.learning.submitForActor).toHaveBeenCalledTimes(1); expect(f.requests.delete).not.toHaveBeenCalled();
  });

  it('retains an unknown domain-transaction outcome so a repeated key cannot submit again', async () => {
    const f = submission();
    f.learning.submitForActor.mockRejectedValueOnce(new Error('Synthetic transaction acknowledgement unavailable'));
    await expect(f.submit()).rejects.toThrow('Synthetic transaction acknowledgement unavailable');
    expect(f.requests.delete).not.toHaveBeenCalled();
    await expect(f.submit()).rejects.toBeInstanceOf(ConflictException);
    expect(f.learning.submitForActor).toHaveBeenCalledTimes(1);
  });

  it('clears a definite pre-commit domain rejection and allows one successful retry with the same key', async () => {
    const f = submission();
    f.learning.submitForActor.mockRejectedValueOnce(new ForbiddenException('Synthetic deadline rejection'));
    await expect(f.submit()).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.row()).toBeNull(); expect(f.requests.delete).toHaveBeenCalledTimes(1);
    const accepted = await f.submit(); expect(accepted.id).toBe('71');
    await expect(f.submit()).resolves.toEqual(accepted);
    expect(f.learning.submitForActor).toHaveBeenCalledTimes(2);
    expect(f.requests.insert).toHaveBeenCalledTimes(2);
  });

  it('submits a practice attempt and persists the module-reported score', async () => {
    const f = service({ id: 44, kind: 'practice', practice: { lab: 'terraform-ansible' } });
    f.requests.findOne.mockResolvedValue(null);
    f.learning.submitPracticeForActor.mockResolvedValue({
      id: 71,
      attempt: 1,
      createdAt: new Date('2026-01-03T00:00:00Z'),
      score: 0.8,
    });
    const result = await f.service.submitAttempt(
      principal,
      binding.externalId,
      { kind: 'practice', score: 0.8, passes: 4, fails: 1, report: 'ok' },
      'synthetic-idempotency-key-002',
    );
    expect(result).toEqual({ id: '71', attempt: 1, createdAt: '2026-01-03T00:00:00.000Z', score: 0.8 });
    expect(f.learning.submitPracticeForActor).toHaveBeenCalledWith(
      44,
      { score: 0.8, passes: 4, fails: 1, report: 'ok', resources: undefined },
      principal.user,
    );
  });

  it('rejects a practice payload submitted against a quiz activity', async () => {
    const f = service({ id: 44, kind: 'quiz' });
    f.requests.findOne.mockResolvedValue(null);
    await expect(
      f.service.submitAttempt(
        principal,
        binding.externalId,
        { kind: 'practice', score: 0.8, passes: 4, fails: 1, report: 'ok' },
        'synthetic-idempotency-key-003',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.learning.submitPracticeForActor).not.toHaveBeenCalled();
  });
});
