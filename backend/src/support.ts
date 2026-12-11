import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma, PrismaClient, Role } from '@prisma/client';
import { Request } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

export const db = new PrismaClient();
export const text = (max: number) => z.string().trim().min(1).max(max);
export const password = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 UTF-8 bytes');
export const coordinates = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
export const place = coordinates.extend({ label: text(255) });
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException(result.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message));
  return result.data;
}

export function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32 || value.startsWith('replace-')) throw new Error('Set JWT_SECRET to a random secret of at least 32 characters.');
  return value;
}

export async function account(req: Request, ...roles: Role[]) {
  let id: string;
  try {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    const claims = jwt.verify(token || '', secret(), { algorithms: ['HS256'], issuer: 'sakay-api', audience: 'sakay-client' });
    if (typeof claims === 'string' || !claims.sub) throw new Error();
    id = claims.sub;
  } catch {
    throw new UnauthorizedException('Sign in to continue');
  }
  const user = await db.account.findUnique({ where: { id } });
  if (!user?.active) throw new UnauthorizedException('Sign in to continue');
  if (roles.length && !roles.includes(user.role)) throw new ForbiddenException('This role cannot perform that action');
  return user;
}

export function session(id: string) {
  return { token: jwt.sign({}, secret(), { algorithm: 'HS256', subject: id, issuer: 'sakay-api', audience: 'sakay-client', expiresIn: '1h' }) };
}

export function missing(): never { throw new NotFoundException('Record not found'); }
export function conflict(message: string): never { throw new ConflictException(message); }

export async function atomic<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(work, { isolationLevel: 'Serializable', maxWait: 5000, timeout: 12000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 3) continue;
      throw error;
    }
  }
}

export function distanceBetween(a: z.infer<typeof coordinates>, b: z.infer<typeof coordinates>) {
  const radians = Math.PI / 180;
  const lat = (b.latitude - a.latitude) * radians;
  const lon = (b.longitude - a.longitude) * radians;
  const term = Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(lon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, term)));
}

