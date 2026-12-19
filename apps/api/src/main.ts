import 'reflect-metadata';
import './infra/load-env';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp, setupSwagger } from './app.setup';
import { appConfig } from './infra/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  setupSwagger(app);
  app.enableShutdownHooks();
  await app.listen(appConfig().port);
  new Logger('Bootstrap').log(`API on :${appConfig().port} (docs at /docs)`);
}
bootstrap();
