import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { QueryFailedError } from 'typeorm';
import { User, UserRole } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PasswordHasherService } from './password-hasher.service';

describe('AuthService', () => {
  let service: AuthService;
  let users: jest.Mocked<
    Pick<
      UsersService,
      'findByEmail' | 'findByIdWithPassword' | 'create' | 'updateOwnAccount'
    >
  >;
  let passwords: jest.Mocked<Pick<PasswordHasherService, 'hash' | 'compare'>>;
  let jwt: jest.Mocked<Pick<JwtService, 'signAsync'>>;

  const makeUser = (overrides: Partial<User> = {}): User =>
    Object.assign(new User(), {
      id: '00000000-0000-4000-8000-000000000001',
      fullName: 'Nguyen Van A',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash-not-a-real-password',
      role: UserRole.CUSTOMER,
      isActive: true,
      sessionVersion: 0,
      ...overrides,
    });

  const user = makeUser();

  beforeEach(() => {
    users = {
      findByEmail: jest.fn(),
      findByIdWithPassword: jest.fn(),
      create: jest.fn(),
      updateOwnAccount: jest.fn(),
    };
    passwords = {
      hash: jest.fn(),
      compare: jest.fn(),
    };
    jwt = { signAsync: jest.fn() };
    service = new AuthService(
      users as unknown as UsersService,
      passwords as unknown as PasswordHasherService,
      jwt as unknown as JwtService,
    );
  });

  it('normalizes email, hashes the password, and returns only public user fields', async () => {
    users.findByEmail.mockResolvedValue(null);
    passwords.hash.mockResolvedValue('$2b$12$hashed-value');
    users.create.mockResolvedValue({
      id: user.id,
      fullName: 'Nguyen Van A',
      email: 'user@example.com',
      passwordHash: '$2b$12$hashed-value',
      role: UserRole.CUSTOMER,
      isActive: true,
      sessionVersion: 0,
    } as User);
    jwt.signAsync.mockResolvedValue('signed-access-token');

    const response = await service.register({
      fullName: ' Nguyen Van A ',
      email: ' User@Example.COM ',
      password: 'a-long-test-password',
    } as RegisterDto);

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(passwords.hash).toHaveBeenCalledWith('a-long-test-password');
    expect(users.create).toHaveBeenCalledWith({
      email: 'user@example.com',
      fullName: 'Nguyen Van A',
      passwordHash: '$2b$12$hashed-value',
    });
    expect(jwt.signAsync).toHaveBeenCalledWith(
      { email: 'user@example.com', sessionVersion: 0 },
      { subject: user.id },
    );
    expect(response).toEqual({
      user: { id: user.id, fullName: 'Nguyen Van A', email: 'user@example.com', role: UserRole.CUSTOMER },
      accessToken: 'signed-access-token',
    });
    expect(JSON.stringify(response)).not.toContain('passwordHash');
    expect(JSON.stringify(response)).not.toContain('a-long-test-password');
  });

  it('rejects an existing email without hashing or creating another account', async () => {
    users.findByEmail.mockResolvedValue(user);

    await expect(
      service.register({
        fullName: 'Nguyen Van A',
        email: 'USER@example.com',
        password: 'a-long-test-password',
      } as RegisterDto),
    ).rejects.toMatchObject({
      response: { code: 'EMAIL_ALREADY_REGISTERED' },
    });
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(users.create).not.toHaveBeenCalled();
  });

  it('maps a concurrent normalized-email unique-index violation to HTTP 409', async () => {
    users.findByEmail.mockResolvedValue(null);
    passwords.hash.mockResolvedValue('$2b$12$hashed-value');
    users.create.mockRejectedValue(
      new QueryFailedError('INSERT INTO users', [], {
        code: '23505',
        constraint: 'users_email_normalized_uq',
      }),
    );

    await expect(
      service.register({
        fullName: 'Nguyen Van A',
        email: 'user@example.com',
        password: 'a-long-test-password',
      } as RegisterDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('logs in with normalized email, bcrypt comparison, and the same response shape', async () => {
    users.findByEmail.mockResolvedValue(user);
    passwords.compare.mockResolvedValue(true);
    jwt.signAsync.mockResolvedValue('signed-access-token');

    const response = await service.login({
      email: ' USER@Example.COM ',
      password: 'a-long-test-password',
    } as LoginDto);

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(passwords.compare).toHaveBeenCalledWith(
      'a-long-test-password',
      user.passwordHash,
    );
    expect(response).toEqual({
      user: { id: user.id, fullName: user.fullName, email: user.email, role: UserRole.CUSTOMER },
      accessToken: 'signed-access-token',
    });
    expect(JSON.stringify(response)).not.toContain('passwordHash');
  });

  it('uses one generic 401 response for unknown email and wrong password', async () => {
    users.findByEmail.mockResolvedValue(null);
    passwords.hash.mockResolvedValue('$2b$12$discarded-test-hash');

    const unknownEmail = service.login({
      email: 'unknown@example.com',
      password: 'a-long-test-password',
    } as LoginDto);
    await expect(unknownEmail).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(unknownEmail).rejects.toMatchObject({
      response: {
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
      },
    });
    expect(passwords.hash).toHaveBeenCalledWith('a-long-test-password');

    users.findByEmail.mockResolvedValue(user);
    passwords.compare.mockResolvedValue(false);
    await expect(
      service.login({
        email: 'user@example.com',
        password: 'wrong-test-password',
      } as LoginDto),
    ).rejects.toMatchObject({
      response: {
        code: 'INVALID_CREDENTIALS',
        message: 'Email or password is incorrect.',
      },
    });
  });

  it('updates fullName without requiring currentPassword or bumping sessionVersion', async () => {
    users.findByIdWithPassword.mockResolvedValue(user);
    users.updateOwnAccount.mockResolvedValue(makeUser({ fullName: 'Nguyen Van B' }));
    jwt.signAsync.mockResolvedValue('refreshed-token');

    const response = await service.updateProfile(user.id, {
      fullName: ' Nguyen Van B ',
    } as UpdateProfileDto);

    expect(passwords.compare).not.toHaveBeenCalled();
    expect(users.updateOwnAccount).toHaveBeenCalledWith(user.id, {
      fullName: 'Nguyen Van B',
      email: undefined,
      expectedPasswordHash: undefined,
      bumpSessionVersion: false,
    });
    expect(response).toEqual({
      user: { id: user.id, fullName: 'Nguyen Van B', email: user.email, role: UserRole.CUSTOMER },
      accessToken: 'refreshed-token',
    });
  });

  it('requires currentPassword to change email, verifies uniqueness, and bumps sessionVersion', async () => {
    users.findByIdWithPassword.mockResolvedValue(user);

    await expect(
      service.updateProfile(user.id, { email: 'new@example.com' } as UpdateProfileDto),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CURRENT_PASSWORD' },
    });

    passwords.compare.mockResolvedValueOnce(false);
    await expect(
      service.updateProfile(user.id, {
        email: 'new@example.com',
        currentPassword: 'wrong-password',
      } as UpdateProfileDto),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CURRENT_PASSWORD' },
    });

    passwords.compare.mockResolvedValueOnce(true);
    users.findByEmail.mockResolvedValueOnce(makeUser({ id: 'other-user-id' }));
    await expect(
      service.updateProfile(user.id, {
        email: 'taken@example.com',
        currentPassword: 'a-long-test-password',
      } as UpdateProfileDto),
    ).rejects.toBeInstanceOf(ConflictException);

    passwords.compare.mockResolvedValueOnce(true);
    users.findByEmail.mockResolvedValueOnce(null);
    users.updateOwnAccount.mockResolvedValueOnce(
      makeUser({ email: 'new@example.com', sessionVersion: 1 }),
    );
    jwt.signAsync.mockResolvedValueOnce('rotated-email-token');

    const response = await service.updateProfile(user.id, {
      email: ' New@Example.COM ',
      currentPassword: 'a-long-test-password',
    } as UpdateProfileDto);

    expect(users.updateOwnAccount).toHaveBeenCalledWith(user.id, {
      fullName: undefined,
      email: 'new@example.com',
      expectedPasswordHash: user.passwordHash,
      bumpSessionVersion: true,
    });
    expect(jwt.signAsync).toHaveBeenCalledWith(
      { email: 'new@example.com', sessionVersion: 1 },
      { subject: user.id },
    );
    expect(response.accessToken).toBe('rotated-email-token');
  });

  it('rejects empty profile updates with EMPTY_PROFILE_UPDATE', async () => {
    await expect(service.updateProfile(user.id, {} as UpdateProfileDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('changes password after verifying currentPassword, rejects unchanged password, and rotates sessionVersion', async () => {
    users.findByIdWithPassword.mockResolvedValue(user);
    passwords.compare.mockResolvedValueOnce(false);

    await expect(
      service.changePassword(user.id, {
        currentPassword: 'wrong-password',
        newPassword: 'BrandNewPassword!2026',
      } as ChangePasswordDto),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_CURRENT_PASSWORD' },
    });

    passwords.compare.mockResolvedValueOnce(true);
    await expect(
      service.changePassword(user.id, {
        currentPassword: 'SamePassword!2026',
        newPassword: 'SamePassword!2026',
      } as ChangePasswordDto),
    ).rejects.toMatchObject({
      response: { code: 'PASSWORD_UNCHANGED' },
    });

    passwords.compare.mockResolvedValueOnce(true);
    passwords.hash.mockResolvedValueOnce('$2b$12$new-password-hash');
    users.updateOwnAccount.mockResolvedValueOnce(
      makeUser({ passwordHash: '$2b$12$new-password-hash', sessionVersion: 1 }),
    );
    jwt.signAsync.mockResolvedValueOnce('rotated-password-token');

    const response = await service.changePassword(user.id, {
      currentPassword: 'old-password',
      newPassword: 'BrandNewPassword!2026',
    } as ChangePasswordDto);

    expect(users.updateOwnAccount).toHaveBeenCalledWith(user.id, {
      passwordHash: '$2b$12$new-password-hash',
      expectedPasswordHash: user.passwordHash,
      bumpSessionVersion: true,
    });
    expect(response.accessToken).toBe('rotated-password-token');
  });
});
