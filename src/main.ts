import './neon/neon.env';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'fs';
import { join } from 'path';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { VideoCallGateway } from './video-calls/video-call.gateway';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  app.use(
    helmet({
      contentSecurityPolicy: false,
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
    : false;
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const clientDist = join(process.cwd(), 'client', 'dist');
  const publicDir = join(process.cwd(), 'public');
  const distIndex = join(clientDist, 'index.html');
  const rootIndex = join(process.cwd(), 'index.html');

  const noCacheHeaders = (res: any, filePath: string) => {
    if (
      filePath.endsWith('sw.js') ||
      filePath.endsWith('index.html') ||
      filePath.endsWith('manifest.webmanifest') ||
      filePath.endsWith('ajo-icon-192.png') ||
      filePath.endsWith('ajo-icon-512.png') ||
      filePath.endsWith('ajo-icon-maskable-512.png') ||
      filePath.endsWith('ajo-emblem-512.png') ||
      filePath.endsWith('ajo-apple-touch-icon.png') ||
      filePath.endsWith('pwa-192x192.png') ||
      filePath.endsWith('pwa-512x512.png') ||
      filePath.endsWith('pwa-maskable-512x512.png') ||
      filePath.endsWith('apple-touch-icon.png') ||
      filePath.endsWith('icon.svg')
    ) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
  };

  if (existsSync(clientDist)) {
    app.useStaticAssets(clientDist, { setHeaders: noCacheHeaders });
  }
  if (existsSync(publicDir)) {
    app.useStaticAssets(publicDir, { setHeaders: noCacheHeaders });
  }

  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', 1);

  expressApp.get('/health', (_req: any, res: any) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  expressApp.get('/', (_req: any, res: any) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    if (existsSync(distIndex)) {
      return res.sendFile(distIndex);
    }
    return res.sendFile(rootIndex);
  });

  const port = Number(process.env.PORT || 3000);
  await app.listen(port, '0.0.0.0');
  app.get(VideoCallGateway).attachToHttpServer(app.getHttpServer());
}

bootstrap();