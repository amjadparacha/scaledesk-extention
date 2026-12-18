import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { AppConfig } from './config';
import { securityHeaders } from './security-headers';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(AppConfig);

  app.disable('x-powered-by');
  app.use(securityHeaders(config.chatwootOrigin));
  // The Vue build lives in ./public next to dist; "/" is served by AppController
  app.useStaticAssets(join(__dirname, '..', 'public'), { index: false });

  await app.listen(config.port);
  console.log(`Calendar listening on :${config.port}`);
}

bootstrap();
