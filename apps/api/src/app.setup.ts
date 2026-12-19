import { BadRequestException, INestApplication, ValidationError, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Shared by main.ts and the e2e tests so both run the same pipeline. */
export function configureApp(app: INestApplication): void {
  // whitelist + forbidNonWhitelisted: unknown query/body fields (e.g. ?regional=NORDESTE) are rejected, not trusted.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, exceptionFactory: validationMessages }));
}

/** Same 400 and same `message: string[]` shape as before; only the wording is pt-BR. DTOs set their own messages. */
export function validationMessages(errors: ValidationError[]): BadRequestException {
  const messages = errors.flatMap((e) =>
    Object.entries(e.constraints ?? {}).map(([rule, text]) =>
      rule === 'whitelistValidation' ? `O campo "${e.property}" não é aceito nesta operação` : text,
    ),
  );
  return new BadRequestException(messages);
}

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Contract Auditor API')
    .setDescription('BFF seguro e multi-tenant do cockpit de auditoria contratual. Cálculos determinísticos; IA só para minuta e Q&A, sempre com aprovação humana.')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config));
}
