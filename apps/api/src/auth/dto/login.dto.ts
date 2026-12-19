import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  /** @example auditor.sul@auditor.local */
  @IsEmail()
  email: string;

  /** @example senha123 */
  @IsString()
  @MinLength(1)
  password: string;
}

export class AuthUserDto {
  /** @example 3f6c1b9e-6e1f-4f0a-9c1b-2d3e4f5a6b7c */
  id: string;
  /** @example auditor.sul@auditor.local */
  email: string;
  /** @example Auditora Sul */
  name: string;
  /** @example REGIONAL_AUDITOR */
  role: string;
  /** Null for corporate users, who read every regional. @example SUL */
  regional: string | null;
}

export class LoginResponseDto {
  accessToken: string;
  /** @example 8h */
  expiresIn: string;
  user: AuthUserDto;
}
