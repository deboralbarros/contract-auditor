import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuditDb } from '../infra/audit-db';
import { AbilityFactory } from './abilities';
import { AuthUser } from './auth.types';
import { IS_PUBLIC, REQUIRED_ABILITY } from './decorators';
import { ERR } from '../common/error-messages';

/**
 * Global: every route needs a valid Bearer JWT unless marked @Public().
 * The database is the authority: the token only proves who the user is. Role, regional and name are read from the
 * user row on every request, so a token outlives neither the user (deleted, or the database recreated: 401, not a
 * foreign-key 500 later) nor a role change.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly db: AuditDb,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException(ERR.tokenMissing);
    let sub: string;
    try {
      sub = (await this.jwt.verifyAsync<{ sub: string }>(token)).sub;
    } catch {
      throw new UnauthorizedException(ERR.tokenInvalid);
    }
    const user = await this.db.user.findUnique({ where: { id: sub } });
    if (!user) throw new UnauthorizedException(ERR.sessionInvalid);
    req.user = { id: user.id, email: user.email, name: user.name, role: user.role, regional: user.regional } satisfies AuthUser;
    return true;
  }
}

/** Global, runs after JwtAuthGuard: enforces the role-level ability declared with @RequireAbility. */
@Injectable()
export class AbilityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly abilities: AbilityFactory,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<{ action: never; subject: never }>(REQUIRED_ABILITY, [ctx.getHandler(), ctx.getClass()]);
    if (!required) return true;
    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (!user || !this.abilities.build(user).can(required.action, required.subject)) throw new ForbiddenException(ERR.roleForbidden);
    return true;
  }
}
