import {
  ForbiddenException,
  UnauthorizedException,
  ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { UserRole } from 'src/user/user-role';

describe('RolesGuard shared role matching', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new RolesGuard(reflector as unknown as Reflector);
  const context = (user?: { role?: UserRole }) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;
  it('preserves the existing behavior of routes without role metadata', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(context())).toBe(true);
  });
  it('denies missing principals on protected routes', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);
    expect(() => guard.canActivate(context())).toThrow(UnauthorizedException);
  });
  it('denies a foreign or missing role and accepts the explicitly declared role', () => {
    reflector.getAllAndOverride.mockReturnValue([UserRole.ADMIN]);
    expect(() =>
      guard.canActivate(context({ role: UserRole.STUDENT })),
    ).toThrow(ForbiddenException);
    expect(() => guard.canActivate(context({}))).toThrow(ForbiddenException);
    expect(guard.canActivate(context({ role: UserRole.ADMIN }))).toBe(true);
  });
});
