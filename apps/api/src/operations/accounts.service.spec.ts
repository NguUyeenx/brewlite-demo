import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { PasswordHasherService } from '../auth/password-hasher.service';
import { User, UserRole } from '../users/user.entity';
import { AccountsService } from './accounts.service';
import { AccountsQueryDto } from './operations.dto';

describe('AccountsService', () => {
  const actorId = '00000000-0000-4000-8000-000000000010';
  const targetId = '00000000-0000-4000-8000-000000000011';

  it('normalizes email and omits passwordHash when creating an account', async () => {
    const savedUser = {
      id: targetId,
      fullName: 'Nhân viên Quầy',
      email: 'staff@brewlite.local',
      role: UserRole.STAFF,
      isActive: true,
      passwordHash: 'hashed',
      sessionVersion: 0,
      createdAt: new Date('2026-11-15T00:00:00Z'),
    } as User;

    const repo = {
      create: jest.fn((value: Partial<User>) => value as User),
      save: jest.fn(async () => savedUser),
    };
    const dataSource = {
      getRepository: jest.fn(() => repo),
    } as unknown as DataSource;
    const passwords = {
      hash: jest.fn(async () => 'hashed'),
    } as unknown as PasswordHasherService;

    const service = new AccountsService(dataSource, passwords);
    const result = await service.create({
      fullName: '  Nhân viên Quầy  ',
      email: '  STAFF@BREWLITE.LOCAL ',
      password: 'StrongPassword!123',
      role: UserRole.STAFF,
    });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'Nhân viên Quầy',
        email: 'staff@brewlite.local',
        role: UserRole.STAFF,
      }),
    );
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).toMatchObject({ id: targetId, email: 'staff@brewlite.local', role: UserRole.STAFF });
  });

  it('maps duplicate normalized email constraint violations to EMAIL_ALREADY_REGISTERED', async () => {
    const uniqueError = new QueryFailedError('INSERT', [], new Error('duplicate') as never);
    (uniqueError as unknown as { driverError: { constraint: string } }).driverError = {
      constraint: 'users_email_normalized_uq',
    };

    const repo = {
      create: jest.fn((value: Partial<User>) => value as User),
      save: jest.fn().mockRejectedValue(uniqueError),
    };
    const dataSource = { getRepository: jest.fn(() => repo) } as unknown as DataSource;
    const passwords = { hash: jest.fn(async () => 'hashed') } as unknown as PasswordHasherService;

    const service = new AccountsService(dataSource, passwords);
    await expect(
      service.create({
        fullName: 'Duplicate',
        email: 'dup@brewlite.local',
        password: 'StrongPassword!123',
        role: UserRole.CUSTOMER,
      }),
    ).rejects.toMatchObject({ response: { code: 'EMAIL_ALREADY_REGISTERED' } });
  });

  it('lists paginated accounts without exposing password hashes', async () => {
    const repo = {
      findAndCount: jest.fn(async () => [
        [
          {
            id: targetId,
            fullName: 'Staff One',
            email: 'staff1@brewlite.local',
            role: UserRole.STAFF,
            isActive: true,
            passwordHash: 'secret',
            createdAt: new Date('2026-11-15T00:00:00Z'),
          } as User,
        ],
        1,
      ]),
    };
    const dataSource = { getRepository: jest.fn(() => repo) } as unknown as DataSource;
    const service = new AccountsService(dataSource, {} as PasswordHasherService);

    const query = Object.assign(new AccountsQueryDto(), { page: 1, pageSize: 12, role: UserRole.STAFF, active: 'true' as const });
    const page = await service.list(query);

    expect(page.total).toBe(1);
    expect(page.items[0]).not.toHaveProperty('passwordHash');
    expect(page.items[0]).toMatchObject({ id: targetId, role: UserRole.STAFF, isActive: true });
  });

  it('prevents an administrator from deactivating or demoting themselves', async () => {
    const service = new AccountsService({} as DataSource, {} as PasswordHasherService);

    await expect(
      service.update(actorId, actorId, {
        fullName: 'Admin',
        role: UserRole.STAFF,
        isActive: true,
      }),
    ).rejects.toMatchObject({ response: { code: 'SELF_ADMIN_LOCKOUT' } });

    await expect(
      service.update(actorId, actorId, {
        fullName: 'Admin',
        role: UserRole.ADMIN,
        isActive: false,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('increments sessionVersion when locking an account or resetting its password', async () => {
    const actor = { id: actorId, role: UserRole.ADMIN, isActive: true } as User;
    const target = {
      id: targetId,
      fullName: 'Staff One',
      email: 'staff1@brewlite.local',
      role: UserRole.STAFF,
      isActive: true,
      sessionVersion: 2,
      passwordHash: 'old-hash',
      createdAt: new Date(),
    } as User;

    const usersRepo = {
      findOneBy: jest.fn(async (where: { id: string }) => (where.id === actorId ? actor : target)),
      save: jest.fn(async (entity: User) => entity),
    };
    const manager = {
      query: jest.fn(async () => []),
      getRepository: jest.fn(() => usersRepo),
    };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const passwords = { hash: jest.fn(async () => 'new-hash') } as unknown as PasswordHasherService;

    const service = new AccountsService(dataSource, passwords);
    await service.update(actorId, targetId, {
      fullName: 'Staff Renamed',
      role: UserRole.STAFF,
      isActive: false,
      password: 'NewStrongPassword!1',
    });

    expect(target.sessionVersion).toBe(3);
    expect(target.passwordHash).toBe('new-hash');
    expect(target.isActive).toBe(false);
    expect(target.fullName).toBe('Staff Renamed');
  });

  it('throws ForbiddenException when actor is no longer an active admin and NotFoundException for missing target', async () => {
    const usersRepo = {
      findOneBy: jest.fn(async () => null),
    };
    const manager = {
      query: jest.fn(async () => []),
      getRepository: jest.fn(() => usersRepo),
    };
    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
    } as unknown as DataSource;
    const service = new AccountsService(dataSource, {} as PasswordHasherService);

    await expect(
      service.update(actorId, targetId, { fullName: 'X', role: UserRole.STAFF, isActive: true }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    usersRepo.findOneBy.mockResolvedValueOnce({ id: actorId } as never).mockResolvedValueOnce(null);
    await expect(
      service.update(actorId, targetId, { fullName: 'X', role: UserRole.STAFF, isActive: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
