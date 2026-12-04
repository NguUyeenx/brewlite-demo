import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../../users/user.entity';
import { UsersService } from '../../users/users.service';

export interface AuthenticatedUser {
  userId: string;
  email: string;
}

export interface AccountIdentity extends AuthenticatedUser {
  fullName: string;
  role: UserRole;
}

interface AccessTokenPayload {
  sub?: unknown;
  sessionVersion?: unknown;
}

@Injectable()
export class JwtStrategy {
  constructor(
    private readonly jwtService: JwtService,
    private readonly users: UsersService,
  ) {}

  async authenticate(token: string): Promise<AccountIdentity> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(
        token,
        { algorithms: ['HS256'] },
      );
    } catch {
      throw this.invalidToken();
    }

    if (typeof payload.sub !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.sub)) {
      throw this.invalidToken();
    }
    const user = await this.users.findById(payload.sub);
    if (!user?.isActive || user.sessionVersion !== (payload.sessionVersion ?? 0)) {
      throw this.invalidToken();
    }
    return { userId: user.id, email: user.email, fullName: user.fullName, role: user.role };
  }

  private invalidToken(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'INVALID_ACCESS_TOKEN',
      message: 'A valid bearer token is required.',
    });
  }
}
