import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, FindOptionsWhere, QueryFailedError, Raw } from 'typeorm';
import { PasswordHasherService } from '../auth/password-hasher.service';
import { User, UserRole } from '../users/user.entity';
import { AccountsQueryDto, CreateAccountDto, UpdateAccountDto } from './operations.dto';

export function accountResponse(user: User) {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
}

@Injectable()
export class AccountsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly passwords: PasswordHasherService,
  ) {}

  async list({ page, pageSize, search, role, active }: AccountsQueryDto) {
    const filters: FindOptionsWhere<User> = {};
    if (role !== undefined) filters.role = role;
    if (active !== undefined) filters.isActive = active === 'true';
    const contains = Raw(
      (column) => `strpos(lower(${column}), lower(:accountSearch)) > 0`,
      { accountSearch: search },
    );
    const [users, total] = await this.dataSource.getRepository(User).findAndCount({
      where: search ? [{ ...filters, fullName: contains }, { ...filters, email: contains }] : filters,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items: users.map(accountResponse), page, pageSize, total };
  }

  async create(input: CreateAccountDto) {
    const users = this.dataSource.getRepository(User);
    const account = users.create({
      fullName: input.fullName.trim(),
      email: input.email.trim().toLowerCase(),
      role: input.role,
      passwordHash: await this.passwords.hash(input.password),
    });
    try {
      return accountResponse(await users.save(account));
    } catch (error) {
      if (error instanceof QueryFailedError &&
          (error.driverError as { constraint?: string }).constraint === 'users_email_normalized_uq') {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_REGISTERED',
          message: 'Email này đã có tài khoản.',
        });
      }
      throw error;
    }
  }

  async update(actorId: string, accountId: string, input: UpdateAccountDto) {
    if (actorId === accountId && (!input.isActive || input.role !== UserRole.ADMIN)) {
      throw new ConflictException({
        code: 'SELF_ADMIN_LOCKOUT',
        message: 'Bạn cần giữ quyền admin và trạng thái hoạt động cho tài khoản đang dùng.',
      });
    }
    const newHash = input.password === undefined ? undefined : await this.passwords.hash(input.password);

    return this.dataSource.transaction(async (manager) => {
      // Serialize changes to administrators and check the actor again under the lock.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['brewlite-account-management']);
      const users = manager.getRepository(User);
      const actor = await users.findOneBy({ id: actorId, role: UserRole.ADMIN, isActive: true });
      if (!actor) throw new ForbiddenException();
      const account = await users.findOneBy({ id: accountId });
      if (!account) {
        throw new NotFoundException({
          code: 'ACCOUNT_NOT_FOUND',
          message: 'Không tìm thấy tài khoản.',
        });
      }

      if (newHash !== undefined) {
        account.passwordHash = newHash;
      }
      if (account.isActive !== input.isActive || newHash !== undefined) {
        account.sessionVersion += 1;
      }
      account.fullName = input.fullName.trim();
      account.role = input.role;
      account.isActive = input.isActive;
      return accountResponse(await users.save(account));
    });
  }
}
