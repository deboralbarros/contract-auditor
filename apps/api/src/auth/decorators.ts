import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Action, SubjectName } from './abilities';
import { AuthUser } from './auth.types';

export const IS_PUBLIC = 'isPublic';
/** Skips authentication (login, health). Everything else requires a valid Bearer token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const REQUIRED_ABILITY = 'requiredAbility';
/** Role-level permission checked by `AbilityGuard` before the handler runs (403 when missing). */
export const RequireAbility = (action: Action, subject: SubjectName) => SetMetadata(REQUIRED_ABILITY, { action, subject });

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);
