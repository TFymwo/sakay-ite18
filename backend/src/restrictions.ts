import { Controller, ForbiddenException, Get, Param, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Request } from 'express';
import { account, atomic, db, missing } from './support';

const pauseMinutes = [30, 60, 240, 480, 1440];
const day = 24 * 60 * 60 * 1000;
function currentStrikes(actorId: string, now: Date) {
  return { actorId, safety: false, reviewedBy: null, holdUntil: null,
    createdAt: { gt: new Date(now.getTime() - day) } };
}

async function activeHold(tx: Prisma.TransactionClient, actorId: string, now: Date) {
  return tx.cancellation.findFirst({ where: { actorId, holdUntil: { gt: now } }, select: { holdUntil: true } });
}

async function state(tx: Prisma.TransactionClient, actorId: string) {
  const now = new Date();
  const hold = await activeHold(tx, actorId, now);
  return { strikes: hold ? 3 : await tx.cancellation.count({ where: currentStrikes(actorId, now) }),
    restrictedUntil: hold?.holdUntil ?? null };
}

export async function assertCanStart(tx: Prisma.TransactionClient, actorId: string) {
  const hold = await activeHold(tx, actorId, new Date());
  if (hold?.holdUntil) throw new ForbiddenException({ statusCode: 403, code: 'CANCELLATION_RESTRICTION',
    restrictedUntil: hold.holdUntil, message: 'New rides paused until ' + hold.holdUntil.toISOString() });
}

export async function recordCancellation(tx: Prisma.TransactionClient, rideId: string, actorId: string, safety: boolean) {
  const now = new Date();
  await tx.cancellation.create({ data: { rideId, actorId, safety, createdAt: now } });
  if (safety) return;
  const where = currentStrikes(actorId, now);
  if (await tx.cancellation.count({ where }) >= 3) {
    // Each distinct expiry groups one previously imposed pause. Waived strikes do not count.
    const previous = await tx.cancellation.groupBy({
      by: ['holdUntil'], where: { actorId, holdUntil: { not: null }, reviewedBy: null },
      having: { rideId: { _count: { gte: 3 } } }, orderBy: { holdUntil: 'desc' },
      take: pauseMinutes.length - 1
    });
    const duration = pauseMinutes[previous.length] * 60_000;
    // A shared expiry identifies the strikes consumed by this hold. They stay spent after expiry.
    await tx.cancellation.updateMany({ where, data: { holdUntil: new Date(now.getTime() + duration) } });
  }
}

@ApiBearerAuth()
@ApiTags('Cancellation policy')
@Controller('cancellations')
export class RestrictionsController {
  @Get('me')
  async me(@Req() req: Request) {
    const user = await account(req, 'passenger', 'driver');
    return atomic(tx => state(tx, user.id));
  }

  @Get('reviews')
  async reviews(@Req() req: Request) {
    await account(req, 'admin');
    const now = new Date();
    return db.cancellation.findMany({ where: { reviewedBy: null, OR: [{ safety: true },
      { holdUntil: { gt: now } }, { holdUntil: null, createdAt: { gt: new Date(now.getTime() - day) } }] },
      orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Patch(':id/review')
  async review(@Req() req: Request, @Param('id') rideId: string) {
    const reviewer = await account(req, 'admin');
    return atomic(async tx => {
      const entry = await tx.cancellation.findUnique({ where: { rideId } });
      if (!entry) missing();
      if (!entry.reviewedBy) {
        await tx.cancellation.update({ where: { rideId }, data: { reviewedBy: reviewer.id } });
        if (entry.holdUntil && entry.holdUntil > new Date()) {
          await tx.cancellation.updateMany({ where: { actorId: entry.actorId, holdUntil: entry.holdUntil }, data: { holdUntil: null } });
        }
      }
      return state(tx, entry.actorId);
    });
  }
}
