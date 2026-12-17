import { NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { ClassAccessService } from 'src/auth/class-access.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt.interface';
import { AssignmentService } from 'src/assignment/assignment.service';
import { UserRole } from 'src/user/user-role';
import { NinetailsController } from './ninetails.controller';

describe('NinetailsController safe projections', () => {
  const user: JwtPayload = { userId: 23, email: 'learner@example.test', role: UserRole.STUDENT };
  const source = {
    id: 11, classId: 101, title: 'Synthetic assignment', description: 'Synthetic public description',
    workerType: 'node_default', maxAttempts: 3, dueDate: null, boilerplateContent: 'const starter = true;',
    answerKey: { content: 'private-answer-key' }, answerKeyContent: 'private-answer-key',
    assignmentTemplates: [{ template: { content: 'private-grader' } }],
    assignmentAttempts: [{ userId: 99, receivedWork: { 'main.ts': 'other-student-source' } }],
    class: { userClasses: [{ user: { email: 'private-class-email@example.test' } }] },
    detectionEvidence: 'staff-only-integrity-evidence',
  };
  function fixture(enabled = 'ninetails') {
    const config = { get: jest.fn(() => enabled) };
    const access = { assertAssignmentAccess: jest.fn().mockResolvedValue(source) };
    const assignments = { findAllUserAssignments: jest.fn().mockResolvedValue([source]), findOne: jest.fn().mockResolvedValue(source) };
    const attempts = { find: jest.fn().mockResolvedValue([]) };
    const controller = new NinetailsController(config as unknown as ConfigService, access as unknown as ClassAccessService, assignments as unknown as AssignmentService, attempts as any);
    return { controller, config, access, assignments, attempts };
  }

  it('protects every route with the same active-account JWT guard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, NinetailsController)).toEqual([JwtAuthGuard]);
    expect(Reflect.getMetadata(PATH_METADATA, NinetailsController)).toBe('platform/ninetails');
  });

  it('hides a disabled module before querying assignments, authorization or attempts', async () => {
    const f = fixture('espeon');
    await expect(f.controller.catalog()).rejects.toBeInstanceOf(NotFoundException);
    await expect(f.controller.context(11, 'false', { user } as any)).rejects.toBeInstanceOf(NotFoundException);
    await expect(f.controller.listAttempts(11, { user } as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(f.assignments.findAllUserAssignments).not.toHaveBeenCalled(); expect(f.assignments.findOne).not.toHaveBeenCalled();
    expect(f.access.assertAssignmentAccess).not.toHaveBeenCalled(); expect(f.attempts.find).not.toHaveBeenCalled();
  });

  it('projects the existing authorized catalog without copying grader, class or student internals', async () => {
    const f = fixture(); const result = await f.controller.catalog();
    expect(f.assignments.findAllUserAssignments).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ id: 11, classId: 101, title: source.title, description: source.description, workerType: 'node_default', maxAttempts: 3, dueDate: null }]);
    for (const privateValue of ['private-answer-key', 'private-grader', 'other-student-source', 'private-class-email', 'staff-only-integrity-evidence', 'const starter']) expect(JSON.stringify(result)).not.toContain(privateValue);
  });

  it('uses explicit manage authorization and obtains detail without embedding attempts', async () => {
    const f = fixture(); const result = await f.controller.context(11, 'true', { user } as any);
    expect(f.access.assertAssignmentAccess).toHaveBeenCalledWith(11, true);
    expect(f.assignments.findOne).toHaveBeenCalledWith(11, false);
    expect(result.actor).toEqual({ application: 'eevee', realm: 'eevee-platform', userId: 23, role: UserRole.STUDENT });
    expect(result.assignment).toEqual({ id: 11, classId: 101, title: source.title, description: source.description, workerType: 'node_default', maxAttempts: 3, boilerplate: 'const starter = true;', dueDate: null });
    expect(JSON.stringify(result)).not.toContain('private-grader'); expect(JSON.stringify(result)).not.toContain('other-student-source');
  });

  it.each(['false', '', undefined, 'TRUE', '1'])('only the exact manage=true value requests privileged context: %s', async manage => {
    const f = fixture(); await f.controller.context(11, manage as string, { user } as any);
    expect(f.access.assertAssignmentAccess).toHaveBeenCalledWith(11, false);
  });

  it('stops immediately on class denial and does not query assignment detail or attempts', async () => {
    const f = fixture(); f.access.assertAssignmentAccess.mockRejectedValue(new NotFoundException());
    await expect(f.controller.context(11, 'true', { user } as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(f.assignments.findOne).not.toHaveBeenCalled(); expect(f.attempts.find).not.toHaveBeenCalled();
  });

  it('returns missing assignment as 404 after successful class authorization', async () => {
    const f = fixture(); f.assignments.findOne.mockResolvedValue(null as any);
    await expect(f.controller.context(11, 'false', { user } as any)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('queries only the authenticated user attempts with a bounded explicit field selection', async () => {
    const f = fixture(); const createdAt = new Date('2026-01-01T12:00:00Z');
    f.attempts.find.mockResolvedValue([{ id: 9, userId: 23, assignmentId: 11, status: 'completed', score: 1, isAcceptable: true, report: 'Student-visible synthetic report', createdAt, sourceSnapshotId: 'a'.repeat(64),
      receivedWork: { 'main.ts': 'private-source' }, refinedReport: 'private-review', user: { email: 'private-email@example.test' }, detectionEvidence: 'staff-only-evidence' }] as any);
    expect(await f.controller.listAttempts(11, { user } as any)).toEqual([{ id: 9, status: 'completed', score: 1, isAcceptable: true, report: 'Student-visible synthetic report', createdAt, sourceSnapshotId: 'a'.repeat(64) }]);
    expect(f.assignments.findOne).toHaveBeenCalledWith(11, false);
    expect(f.attempts.find).toHaveBeenCalledWith({ where: { assignmentId: 11, userId: 23 }, order: { id: 'DESC' }, take: 20,
      select: { id: true, status: true, score: true, isAcceptable: true, report: true, createdAt: true, sourceSnapshotId: true } });
  });

  it('does not query attempts when the existing assignment service rejects access', async () => {
    const f = fixture(); f.assignments.findOne.mockRejectedValue(new NotFoundException());
    await expect(f.controller.listAttempts(11, { user } as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(f.attempts.find).not.toHaveBeenCalled();
  });
});
