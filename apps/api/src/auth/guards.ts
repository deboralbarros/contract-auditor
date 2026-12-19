import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AbilityFactory } from './abilities';
import { AuthUser } from './auth.types';
import { IS_PUBLIC, REQUIRED_ABILITY } from './decorators';

/** Global: every route needs a valid Bearer JWT unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Token ausente');
    try {
      const p = await this.jwt.verifyAsync<{ sub: string; email: string; name: string; role: AuthUser['role']; regional: string | null }>(token);
      req.user = { id: p.sub, email: p.email, name: p.name, role: p.role, regional: p.regional } satisfies AuthUser;
      return true;
    } catch {
      throw new UnauthorizedException('Token inválido ou expirado');
    }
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
    if (!user || !this.abilities.build(user).can(required.action, required.subject)) throw new ForbiddenException('Seu papel não permite esta operação');
    return true;
  }
}
