import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './user.entity';

export interface CreateUserRecord {
  email: string;
  passwordHash: string;
  fullName: string;
}

export interface UpdateOwnAccountRecord {
  fullName?: string;
  email?: string;
  passwordHash?: string;
  expectedPasswordHash?: string;
  bumpSessionVersion?: boolean;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('LOWER(user.email) = :email', { email: email.trim().toLowerCase() })
      .getOne();
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ id });
  }

  findByIdWithPassword(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id })
      .getOne();
  }

  create(record: CreateUserRecord): Promise<User> {
    const user = this.usersRepository.create({
      ...record,
      email: record.email.trim().toLowerCase(),
      fullName: record.fullName.trim(),
    });
    return this.usersRepository.save(user);
  }

  updateOwnAccount(
    id: string,
    patch: UpdateOwnAccountRecord,
  ): Promise<User | null> {
    return this.usersRepository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(User);
      const user = await repo
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id })
        .setLock('pessimistic_write')
        .getOne();
      if (!user?.isActive) {
        return null;
      }
      if (
        patch.expectedPasswordHash !== undefined &&
        user.passwordHash !== patch.expectedPasswordHash
      ) {
        return null;
      }
      if (patch.fullName !== undefined) {
        user.fullName = patch.fullName.trim();
      }
      if (patch.email !== undefined) {
        user.email = patch.email.trim().toLowerCase();
      }
      if (patch.passwordHash !== undefined) {
        user.passwordHash = patch.passwordHash;
      }
      if (patch.bumpSessionVersion) {
        user.sessionVersion += 1;
      }
      return repo.save(user);
    });
  }
}
