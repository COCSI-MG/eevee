import { DataSource } from 'typeorm';
import { Test } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import * as request from 'supertest';
import { Class } from './entities/class.entity';
import { ClassInvitation } from './entities/class-invitation.entity';
import { ClassController } from './class.controller';
import { ClassService } from './class.service';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../user/user-role';
import { UserClass } from '../user-class/entities/user-class.entity';
import { UserClassService } from '../user-class/user-class.service';
import { ClassAccessService } from '../auth/class-access.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Assignment } from '../assignment/entities/assignment.entity';
import { Template } from '../template/entities/template.entity';

// Explicit opt-in, matching the assignment-loading harness. Never load the app .env.
const target = new URL(process.env.EEVEE_TEST_DATABASE_URL || 'http://missing');
if (
  !['postgres:', 'postgresql:'].includes(target.protocol) ||
  !['localhost', '127.0.0.1'].includes(target.hostname) ||
  target.pathname !== '/eevee_harness' ||
  target.search ||
  target.hash
) {
  throw new Error(
    'Use EEVEE_TEST_DATABASE_URL for a disposable local eevee_harness database',
  );
}

describe('empty class enrollment over HTTP and PostgreSQL', () => {
  const schema = `class_enrollment_${process.pid}_${Date.now()}`;
  const source = new DataSource({
    type: 'postgres',
    url: target.href,
    schema,
    entities: [__dirname + '/../**/*.entity.ts'],
  });
  let app: INestApplication;
  let student: User;

  beforeAll(async () => {
    await source.initialize();
    await source.query(`CREATE SCHEMA "${schema}"`);
    await source.synchronize();
    const users = source.getRepository(User);
    const admin = await users.save({
      name: 'Admin',
      email: 'admin@harness.invalid',
      role: UserRole.ADMIN,
      passwordHash: 'synthetic',
    });
    student = await users.save({
      name: 'Student',
      email: 'student@harness.invalid',
      role: UserRole.STUDENT,
      passwordHash: 'synthetic',
    });
    const context = {
      getUser: () => ({ userId: admin.id, role: UserRole.ADMIN }),
    } as any;
    const classes = source.getRepository(Class);
    const enrollments = source.getRepository(UserClass);
    const access = new ClassAccessService(
      classes,
      enrollments,
      source.getRepository(Assignment),
      source.getRepository(Template),
      context,
    );
    const service = new ClassService(
      classes,
      users,
      source.getRepository(ClassInvitation),
      new UserClassService(enrollments),
      context,
      access,
    );
    const module = await Test.createTestingModule({
      controllers: [ClassController],
      providers: [{ provide: ClassService, useValue: service }],
    })
      // Test enrollment behavior as an administrator; authentication has separate tests.
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (source.isInitialized) {
      try {
        await source.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      } finally {
        await source.destroy();
      }
    }
  });

  it.each([undefined, []])(
    'creates and reloads an empty class with students=%j',
    async (students) => {
      const response = await request(app.getHttpServer())
        .post('/v1/class')
        .send({ name: 'Empty class', students })
        .expect(201);
      const loaded = await request(app.getHttpServer())
        .get(`/v1/class/${response.body.id}`)
        .expect(200);
      expect(loaded.body.userClasses).toEqual([]);
      expect(
        await source
          .getRepository(UserClass)
          .countBy({ classId: response.body.id }),
      ).toBe(0);
    },
  );

  it('preserves omitted enrollments, removes explicit empty enrollments and allows reenrollment', async () => {
    const response = await request(app.getHttpServer())
      .post('/v1/class')
      .send({ name: 'Enrolled class', students: [student.id] })
      .expect(201);
    const id = response.body.id;
    const reloadStudents = async () => {
      const loaded = await request(app.getHttpServer())
        .get(`/v1/class/${id}`)
        .expect(200);
      return loaded.body.userClasses.map(
        (entry: { userId: number }) => entry.userId,
      );
    };
    expect(await reloadStudents()).toEqual([student.id]);
    await request(app.getHttpServer())
      .patch(`/v1/class/${id}`)
      .send({ name: 'Renamed class' })
      .expect(200);
    expect(await reloadStudents()).toEqual([student.id]);
    const cleared = await request(app.getHttpServer())
      .patch(`/v1/class/${id}`)
      .send({ students: [] })
      .expect(200);
    expect(cleared.body.name).toBe('Renamed class');
    expect(await reloadStudents()).toEqual([]);
    expect(await source.getRepository(UserClass).countBy({ classId: id })).toBe(
      0,
    );
    await request(app.getHttpServer())
      .patch(`/v1/class/${id}`)
      .send({ students: [student.id] })
      .expect(200);
    expect(await reloadStudents()).toEqual([student.id]);
  });
});
