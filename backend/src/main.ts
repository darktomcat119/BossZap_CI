import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { LoggerService } from './config/logger.service';
import { initSentry } from './config/sentry';

async function bootstrap() {
  // No-op unless SENTRY_DSN is set; init before app creation so early
  // failures are still captured.
  const sentryEnabled = initSentry();

  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });

  const configService = app.get(ConfigService);
  const logger = app.get(LoggerService);
  app.useLogger(logger);
  if (sentryEnabled) logger.log('Sentry error tracking enabled', 'Bootstrap');

  app.use(helmet());
  app.enableCors({
    origin: [
      configService.get<string>('APP_URL', 'http://localhost:3001'),
      configService.get<string>('ADMIN_URL', 'http://localhost:3002'),
      configService.get<string>('LANDING_URL', 'http://localhost:3003'),
    ],
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('BossZap API')
    .setDescription('BossZap backend API documentation')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = configService.get<number>('PORT', 3000);
  await app.listen(port);
  logger.log(`BossZap backend running on port ${port}`, 'Bootstrap');
}

bootstrap();
