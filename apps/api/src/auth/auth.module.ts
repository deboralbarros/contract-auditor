import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { appConfig } from '../infra/config';
import { AbilityFactory } from './abilities';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AbilityGuard, JwtAuthGuard } from './guards';

@Global()
@Module({
  imports: [JwtModule.register({ global: true, secret: appConfig().jwtSecret, signOptions: { expiresIn: appConfig().jwtExpiresIn as never } })],
  controllers: [AuthController],
  providers: [
    AuthService,
    AbilityFactory,
    { provide: APP_GUARD, useClass: JwtAuthGuard }, // order matters: authenticate first, then authorise
    { provide: APP_GUARD, useClass: AbilityGuard },
  ],
  exports: [AbilityFactory],
})
export class AuthModule {}
