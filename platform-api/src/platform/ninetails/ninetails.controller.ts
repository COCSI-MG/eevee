import { Controller, Get, Header, NotFoundException, Param, ParseIntPipe, Query, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt.interface';
import { ClassAccessService } from 'src/auth/class-access.service';
import { AssignmentService } from 'src/assignment/assignment.service';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { findEnabledPlatformModule } from '../modules/module-registry';

/** Same-account host adapter. Every call reuses EEVEE's active-account and class authorization. */
@Controller('platform/ninetails')
@UseGuards(JwtAuthGuard)
export class NinetailsController {
  constructor(
    private readonly config: ConfigService,
    private readonly access: ClassAccessService,
    private readonly assignments: AssignmentService,
    @InjectRepository(Attempt) private readonly attempts: Repository<Attempt>,
  ) {}
  private assertEnabled() {
    if (!findEnabledPlatformModule('ninetails', this.config.get<string>('PLATFORM_MODULES_ENABLED'))) throw new NotFoundException();
  }
  @Get('catalog')
  @Header('Cache-Control', 'no-store')
  async catalog() {
    this.assertEnabled();
    const assignments = await this.assignments.findAllUserAssignments();
    return assignments.map(assignment => ({ id: assignment.id, classId: assignment.classId, title: assignment.title,
      description: assignment.description, workerType: assignment.workerType, maxAttempts: assignment.maxAttempts, dueDate: assignment.dueDate ?? null }));
  }
  @Get('assignments/:id/context')
  @Header('Cache-Control', 'no-store')
  async context(@Param('id', ParseIntPipe) id: number, @Query('manage') manage: string, @Req() request: Request & { user: JwtPayload }) {
    this.assertEnabled();
    await this.access.assertAssignmentAccess(id, manage === 'true');
    const assignment = await this.assignments.findOne(id, false);
    if (!assignment) throw new NotFoundException();
    return {
      actor: { application: 'eevee', realm: 'eevee-platform', userId: request.user.userId, role: request.user.role },
      assignment: {
        id: assignment.id, classId: assignment.classId, title: assignment.title, description: assignment.description,
        workerType: assignment.workerType, maxAttempts: assignment.maxAttempts,
        boilerplate: assignment.boilerplateContent ?? '', dueDate: assignment.dueDate ?? null,
      },
    };
  }
  @Get('assignments/:id/attempts')
  @Header('Cache-Control', 'no-store')
  async listAttempts(@Param('id', ParseIntPipe) id: number, @Req() request: Request & { user: JwtPayload }) {
    this.assertEnabled();
    await this.assignments.findOne(id, false);
    const rows = await this.attempts.find({ where: { assignmentId: id, userId: request.user.userId }, order: { id: 'DESC' }, take: 20,
      select: { id: true, status: true, score: true, isAcceptable: true, report: true, createdAt: true, sourceSnapshotId: true } });
    return rows.map(attempt => ({ id: attempt.id, status: attempt.status, score: attempt.score, isAcceptable: attempt.isAcceptable,
      report: attempt.report, createdAt: attempt.createdAt, sourceSnapshotId: attempt.sourceSnapshotId }));
  }
}
