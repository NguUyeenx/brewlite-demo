import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../users/user.entity';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let reflector: Reflector;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function makeContext(role?: UserRole): ExecutionContext {
    return {
      getHandler: () => () => undefined,
      getClass: () => class DummyController {},
      switchToHttp: () => ({
        getRequest: () => ({ user: role ? { userId: 'u-1', role } : undefined }),
      }),
    } as unknown as ExecutionContext;
  }

  it('allows a user whose role matches handler or class metadata', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([UserRole.ADMIN, UserRole.STAFF]);

    expect(guard.canActivate(makeContext(UserRole.STAFF))).toBe(true);
    expect(guard.canActivate(makeContext(UserRole.ADMIN))).toBe(true);
  });

  it('rejects a user whose role is not in allowed roles', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([UserRole.ADMIN]);

    expect(guard.canActivate(makeContext(UserRole.CUSTOMER))).toBe(false);
    expect(guard.canActivate(makeContext(UserRole.STAFF))).toBe(false);
  });

  it('rejects unauthenticated requests without user identity', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([UserRole.CUSTOMER]);

    expect(guard.canActivate(makeContext(undefined))).toBe(false);
  });
});
