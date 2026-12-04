import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from './auth/dto/register.dto';
import { PasswordHasherService } from './auth/password-hasher.service';
import AppDataSource from './data-source';
import { User, UserRole } from './users/user.entity';

async function bootstrapAdmin(): Promise<void> {
  try {
    const input = plainToInstance(RegisterDto, {
      fullName: process.env.BOOTSTRAP_ADMIN_NAME,
      email: process.env.BOOTSTRAP_ADMIN_EMAIL,
      password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
    });
    const errors = await validate(input);
    if (errors.length > 0) {
      console.error('Set valid BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and BOOTSTRAP_ADMIN_PASSWORD.');
      process.exitCode = 1;
      return;
    }

    await AppDataSource.initialize();
    const passwordHash = await new PasswordHasherService().hash(input.password);
    const result = await AppDataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['brewlite-account-management']);
      const users = manager.getRepository(User);
      if (await users.existsBy({ role: UserRole.ADMIN, isActive: true })) return 'exists';
      const inserted = await users.createQueryBuilder().insert().values({
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        role: UserRole.ADMIN,
      }).orIgnore().returning('id').execute();
      return inserted.identifiers[0]?.id ? 'created' : 'email-conflict';
    });
    if (result === 'email-conflict') {
      console.error('The bootstrap email is already in use. Choose an unused email.');
      process.exitCode = 1;
    } else {
      console.log(result === 'created' ? 'First admin account created.' : 'An active admin already exists.');
    }
  } catch {
    console.error('Admin bootstrap failed. Confirm the database connection and pending migrations.');
    process.exitCode = 1;
  } finally {
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  }
}

void bootstrapAdmin();
