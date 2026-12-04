import { EntityManager } from 'typeorm';
import { PasswordHasherService } from './auth/password-hasher.service';
import AppDataSource from './data-source';
import { seedDemoProducts } from './products/demo-products.seed';
import { User, UserRole } from './users/user.entity';

interface DemoAccountSeed {
  email: string;
  legacyEmail: string;
  fullName: string;
  role: UserRole;
  password: string;
}

const DEMO_ACCOUNTS: readonly DemoAccountSeed[] = [
  {
    email: 'admin@brew.vn',
    legacyEmail: 'admin@brewlite.local',
    fullName: 'Quản trị BrewLite',
    role: UserRole.ADMIN,
    password: '12345678',
  },
  {
    email: 'staff@brew.vn',
    legacyEmail: 'staff@brewlite.local',
    fullName: 'Nhân viên Pha chế',
    role: UserRole.STAFF,
    password: '12345678',
  },
  {
    email: 'user@brew.vn',
    legacyEmail: 'customer@brewlite.local',
    fullName: 'Khách hàng BrewLite',
    role: UserRole.CUSTOMER,
    password: '12345678',
  },
];

async function seedDemoAccounts(manager: EntityManager): Promise<{ created: string[]; updated: string[]; skipped: string[] }> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['brewlite-account-management']);
  const users = manager.getRepository(User);
  const hasher = new PasswordHasherService();
  const created: string[] = [];
  const updated: string[] = [];
  const skipped: string[] = [];

  for (const account of DEMO_ACCOUNTS) {
    const existing = (await manager.query(
      'SELECT id FROM "users" WHERE LOWER("email") = LOWER($1) LIMIT 1',
      [account.email],
    )) as Array<{ id: string }>;
    if (existing.length > 0) {
      skipped.push(account.email);
      continue;
    }

    const legacy = (await manager.query(
      'SELECT id FROM "users" WHERE LOWER("email") = LOWER($1) LIMIT 1',
      [account.legacyEmail],
    )) as Array<{ id: string }>;
    const passwordHash = await hasher.hash(account.password);
    if (legacy.length > 0) {
      await manager.query(
        'UPDATE "users" SET "email" = $1, "passwordHash" = $2, "sessionVersion" = "sessionVersion" + 1 WHERE id = $3',
        [account.email, passwordHash, legacy[0].id],
      );
      updated.push(account.email);
      continue;
    }

    await users
      .createQueryBuilder()
      .insert()
      .values({
        email: account.email,
        fullName: account.fullName,
        role: account.role,
        passwordHash,
        isActive: true,
      })
      .orIgnore()
      .execute();
    created.push(account.email);
  }

  return { created, updated, skipped };
}

async function runSeed(): Promise<void> {
  try {
    await AppDataSource.initialize();
    const result = await AppDataSource.transaction(async (manager) => {
      // Serialize this script against concurrent runs without adding schema.
      await manager.query('SELECT pg_advisory_xact_lock(13568, 2)');
      return seedDemoProducts(manager);
    });

    for (const name of result.inserted) {
      console.log(`[seed] inserted: ${name}`);
    }
    for (const name of result.alreadyPresent) {
      console.log(`[seed] already present, unchanged: ${name}`);
    }
    for (const conflict of result.conflicts) {
      console.warn(
        `[seed] skipped name conflict: "${conflict.name}" already belongs to id ${conflict.existingId}`,
      );
    }
    console.log(
      `[seed] summary: ${result.inserted.length} inserted, ${result.alreadyPresent.length} unchanged, ${result.conflicts.length} conflict(s) skipped.`,
    );

    if (process.env.SEED_DEMO_ACCOUNTS?.trim().toLowerCase() === 'true') {
      const accountResult = await AppDataSource.transaction((manager) => seedDemoAccounts(manager));
      console.log(
        `[seed] demo accounts: ${accountResult.created.length} created, ${accountResult.updated.length} updated, ${accountResult.skipped.length} already present.`,
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error.';
    console.error(`[seed] failed: ${message}`);
    process.exitCode = 1;
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
}

void runSeed();
