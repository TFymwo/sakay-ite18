import 'dotenv/config';
import 'reflect-metadata';
import { ArgumentsHost, Catch, ExceptionFilter, Get, Controller, HttpException, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { AccountsController } from './accounts';
import { ApplicationsController } from './applications';
import { RidesController, expireRequests } from './rides';
import { RestrictionsController } from './restrictions';
import { CatalogController } from './catalog';
import { completeOpenApi } from './openapi';
import { db, secret } from './support';

@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (error instanceof HttpException) {
      const statusCode = error.getStatus();
      const body = error.getResponse();
      return res.status(statusCode).json(typeof body === 'string' ? { statusCode, message: body } : body);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2003','P2034'].includes(error.code)) {
      return res.status(409).json({ statusCode: 409, message: 'A record conflicts with this request. Refresh and retry.' });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return res.status(404).json({ statusCode: 404, message: 'Record not found' });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2024','P2028'].includes(error.code)) {
      console.error('Database transaction unavailable:', error.code);
      return res.status(503).json({ statusCode: 503, message: 'The database is busy. Try again shortly.' });
    }
    console.error('API error:', error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code : error instanceof Error ? error.name : 'UnknownError');
    return res.status(500).json({ statusCode: 500, message: 'An unexpected error occurred' });
  }
}

@Controller('health')
class HealthController {
  @Get()
  async health() { await db.$queryRaw`SELECT 1`; return { status: 'ok' }; }
}

@Module({ controllers: [AccountsController, ApplicationsController, RidesController, CatalogController, RestrictionsController, HealthController] })
class AppModule {}

async function start() {
  secret();
  await db.$connect();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const plain = process.env.ADMIN_PASSWORD;
  if (email && plain) {
    if (plain.length < 12 || Buffer.byteLength(plain) > 72 || plain.startsWith('replace-')) throw new Error('Set a unique ADMIN_PASSWORD of 12–72 bytes.');
    const existing = await db.account.findUnique({ where: { email } });
    if (existing && existing.role !== 'admin') throw new Error('The reviewer email belongs to a non-admin account.');
    if (!existing) await db.account.create({ data: { email, fullName: 'Sakay Reviewer', role: 'admin', passwordHash: await bcrypt.hash(plain, 12) } });
  }
  const app = await NestFactory.create(AppModule);
  const proxyHops = process.env.TRUST_PROXY_HOPS;
  if (proxyHops && /^[1-9][0-9]*$/.test(proxyHops)) app.getHttpAdapter().getInstance().set('trust proxy', Number(proxyHops));
  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: { directives: { scriptSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'] } } }));
  app.use('/api/auth', rateLimit({ windowMs: 60_000, limit: 15, message: { statusCode: 429, message: 'Too many requests' } }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 400, message: { statusCode: 429, message: 'Too many requests' } }));
  app.enableCors({ origin: (process.env.FRONTEND_ORIGINS || 'http://localhost:3000,http://localhost:3001').split(',').map(item => item.trim()) });
  app.useGlobalFilters(new Errors());
  const config = new DocumentBuilder().setTitle('Sakay Backend').setVersion('1.0').addBearerAuth().build();
  SwaggerModule.setup('api/docs', app, completeOpenApi(SwaggerModule.createDocument(app, config)));
  await expireRequests();
  const timer = setInterval(() => void expireRequests().catch(() => console.error('Request expiry failed')), 10_000);
  timer.unref();
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT || 4000), process.env.HOST || '127.0.0.1');
}
void start().catch(error => { console.error(error.message); process.exit(1); });

