import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { QueryFailedError } from 'typeorm';
import { User, UserRole } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PasswordHasherService } from './password-hasher.service';

export interface PublicUserResponse {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

export interface AuthenticationResponse {
  user: PublicUserResponse;
  accessToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly jwtService: JwtService,
  ) {}

  async register(input: RegisterDto): Promise<AuthenticationResponse> {
    const email = input.email.trim().toLowerCase();
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw this.emailConflict();
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    try {
      const user = await this.usersService.create({
        email,
        passwordHash,
        fullName: input.fullName.trim(),
      });
      return this.createAuthenticationResponse(user);
    } catch (error) {
      if (this.isEmailUniqueViolation(error)) {
        throw this.emailConflict();
      }
      throw error;
    }
  }

  async login(input: LoginDto): Promise<AuthenticationResponse> {
    const email = input.email.trim().toLowerCase();
    const user = await this.usersService.findByEmail(email);
    if (!user) {
      // Spend comparable bcrypt work for an unknown address to reduce enumeration timing.
      await this.passwordHasher.hash(input.password);
      throw this.invalidCredentials();
    }

    const passwordMatches = await this.passwordHasher.compare(
      input.password,
      user.passwordHash,
    );
    if (!passwordMatches || !user.isActive) {
      throw this.invalidCredentials();
    }

    return this.createAuthenticationResponse(user);
  }

  async updateProfile(
    userId: string,
    input: UpdateProfileDto,
  ): Promise<AuthenticationResponse> {
    if (input.fullName === undefined && input.email === undefined) {
      throw new BadRequestException({
        code: 'EMPTY_PROFILE_UPDATE',
        message: 'Provide at least fullName or email to update.',
      });
    }

    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user?.isActive) {
      throw this.invalidToken();
    }

    const nextFullName = input.fullName?.trim();
    const nextEmail = input.email?.trim().toLowerCase();
    const emailChanged =
      nextEmail !== undefined && nextEmail !== user.email.toLowerCase();

    if (emailChanged) {
      if (!input.currentPassword) {
        throw this.invalidCurrentPassword();
      }
      const passwordMatches = await this.passwordHasher.compare(
        input.currentPassword,
        user.passwordHash,
      );
      if (!passwordMatches) {
        throw this.invalidCurrentPassword();
      }
      const existing = await this.usersService.findByEmail(nextEmail);
      if (existing && existing.id !== user.id) {
        throw this.emailConflict();
      }
    }

    try {
      const updated = await this.usersService.updateOwnAccount(userId, {
        fullName: nextFullName,
        email: emailChanged ? nextEmail : undefined,
        expectedPasswordHash: emailChanged ? user.passwordHash : undefined,
        bumpSessionVersion: emailChanged,
      });
      if (!updated) {
        throw this.invalidToken();
      }
      return this.createAuthenticationResponse(updated);
    } catch (error) {
      if (this.isEmailUniqueViolation(error)) {
        throw this.emailConflict();
      }
      throw error;
    }
  }

  async changePassword(
    userId: string,
    input: ChangePasswordDto,
  ): Promise<AuthenticationResponse> {
    const user = await this.usersService.findByIdWithPassword(userId);
    if (!user?.isActive) {
      throw this.invalidToken();
    }

    const passwordMatches = await this.passwordHasher.compare(
      input.currentPassword,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw this.invalidCurrentPassword();
    }

    if (input.newPassword === input.currentPassword) {
      throw new BadRequestException({
        code: 'PASSWORD_UNCHANGED',
        message: 'New password must be different from the current password.',
      });
    }

    const nextPasswordHash = await this.passwordHasher.hash(input.newPassword);
    const updated = await this.usersService.updateOwnAccount(userId, {
      passwordHash: nextPasswordHash,
      expectedPasswordHash: user.passwordHash,
      bumpSessionVersion: true,
    });
    if (!updated) {
      throw this.invalidToken();
    }
    return this.createAuthenticationResponse(updated);
  }

  private async createAuthenticationResponse(
    user: User,
  ): Promise<AuthenticationResponse> {
    const publicUser: PublicUserResponse = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
    };
    const accessToken = await this.jwtService.signAsync(
      { email: user.email, sessionVersion: user.sessionVersion },
      { subject: user.id },
    );
    return { user: publicUser, accessToken };
  }

  private isEmailUniqueViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }
    const driverError = (
      error as QueryFailedError & {
        driverError?: { code?: string; constraint?: string };
      }
    ).driverError;
    return (
      driverError?.code === '23505' &&
      driverError.constraint === 'users_email_normalized_uq'
    );
  }

  private emailConflict(): ConflictException {
    return new ConflictException({
      code: 'EMAIL_ALREADY_REGISTERED',
      message: 'An account with this email already exists.',
    });
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect.',
    });
  }

  private invalidCurrentPassword(): BadRequestException {
    return new BadRequestException({
      code: 'INVALID_CURRENT_PASSWORD',
      message: 'Current password is incorrect.',
    });
  }

  private invalidToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'INVALID_ACCESS_TOKEN',
      message: 'A valid bearer token is required.',
    });
  }
}
