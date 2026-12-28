import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';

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

  app.setGlobalPrefix('api/v1');

  const allowedOrigins = (
    process.env.CORS_ORIGIN ||
    'https://epc-biling.sjindal3-be23.workers.dev,http://localhost:5173'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  const port = process.env.API_PORT || 3000;
  await app.listen(port);
  logger.log(`EPC BillFlow API service listening on port ${port}`);
}

bootstrap().catch((err) => {
  console.error('Fatal bootstrapping error:', err);
  process.exit(1);
});