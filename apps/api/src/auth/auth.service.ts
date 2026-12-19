import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuditDb } from '../infra/audit-db';
import { appConfig } from '../infra/config';
import { LoginResponseDto } from './dto/login.dto';
import { hashPassword, verifyPassword } from './password';
import { ERR } from '../common/error-messages';

const DUMMY_HASH = hashPassword('dummy-password-for-timing');

@Injectable()
export class AuthService {
  constructor(
    private readonly db: AuditDb,
    private readonly jwt: JwtService,
  ) {}

  async login(email: string, password: string): Promise<LoginResponseDto> {
    const user = await this.db.user.findUnique({ where: { email: email.toLowerCase() } });
    // Always run one hash verification so "unknown user" and "wrong password" take the same time and answer.
    const ok = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException(ERR.invalidCredentials);

    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, name: user.name, role: user.role, regional: user.regional });
    return { accessToken, expiresIn: appConfig().jwtExpiresIn, user: { id: user.id, email: user.email, name: user.name, role: user.role, regional: user.regional } };
  }
}
