import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../users/user.entity';
import type { AccountIdentity } from '../strategies/jwt.strategy';

const ROLE_METADATA = 'allowedRoles';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLE_METADATA, roles);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<UserRole[]>(ROLE_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    const { user } = context.switchToHttp().getRequest<{ user?: AccountIdentity }>();
    return Boolean(user && allowed?.includes(user.role));
  }
}
