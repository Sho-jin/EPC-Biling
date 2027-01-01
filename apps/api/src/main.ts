import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';
import helmet from 'helmet';
import { resolveAllowedOrigins } from './security/cors.config';

async function bootstrap() {
  for (const key of ['JWT_SECRET', 'REFRESH_TOKEN_SECRET']) {
    const value = process.env[key];
    if (!value || value.length < 32) throw new Error(`${key} must be configured with at least 32 characters`);
  }
  if (process.env.JWT_SECRET === process.env.REFRESH_TOKEN_SECRET) {
    throw new Error('JWT_SECRET and REFRESH_TOKEN_SECRET must be different');
  }
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: resolveAllowedOrigins(process.env.CORS_ORIGIN, process.env.NODE_ENV), credentials: true });
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be a valid TCP port');
  await app.listen(port);
  logger.log(`EPC BillFlow API service listening on port ${port}`);
}
bootstrap().catch((err) => { console.error('Fatal bootstrapping error:', err); process.exit(1); });
