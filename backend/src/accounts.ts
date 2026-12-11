import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import bcrypt from 'bcryptjs';
import { Request } from 'express';
import { z } from 'zod';
import { account, atomic, conflict, coordinates, db, parse, password, session, text } from './support';

const phone = z.string().regex(/^\+639\d{9}$/, 'Use +639 followed by nine digits');
const email = z.string().trim().email().max(254).transform(value => value.toLowerCase());
export const latest = { orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }], take: 1, include: { review: true } };
const documentLabels = {
  license: "Driver's license",
  registration: 'Motorcycle OR/CR',
  clearance: 'NBI clearance'
};
export function eligibleVehicle(vehicle: { retiredAt: Date | null; needsReview: boolean; applications: { status: string; withdrawnAt: Date | null }[] }) {
  const application = vehicle.applications[0];
  return !vehicle.retiredAt && !vehicle.needsReview && application?.status === 'approved' && !application.withdrawnAt;
}
export async function profile(id: string) {
  const user = await db.account.findUniqueOrThrow({ where: { id }, include: {
    motorcycles: { orderBy: { id: 'asc' }, include: {
      model: true,
      applications: { ...latest, include: { ...latest.include, documents: { select: { kind: true } } } }
    } }
  } });
  const vehicle = user.motorcycles.find(eligibleVehicle) || user.motorcycles.find(item => !item.retiredAt);
  const last = vehicle?.applications[0];
  const documentKinds = new Set(last && !last.withdrawnAt ? last.documents.map(document => document.kind) : []);
  const submittedDocuments = user.role === 'driver'
    ? Object.entries(documentLabels).filter(([kind]) => documentKinds.has(kind)).map(([, label]) => label)
    : undefined;
  const parts = user.fullName.split(/\s+/);
  return { id, role: user.role, firstName: parts[0], lastName: parts.length > 1 ? parts.at(-1) : '', fullName: user.fullName,
    email: user.email, phone: user.phone || '', memberSince: user.createdAt, defaultPaymentMethod: user.defaultPaymentMethod,
    online: user.online, driverId: user.role === 'driver' ? id : undefined, motorcycleModel: vehicle?.model.label,
    motorcycleColor: vehicle?.color, plateNumber: vehicle?.plate, verificationStatus: vehicle && eligibleVehicle(vehicle) ? 'approved' : last?.status === 'rejected' && !last.withdrawnAt ? 'rejected' : 'pending',
    rejectionReason: last?.review?.reason, submittedDocuments, motorcycles: user.motorcycles.map(item => ({
      id: item.id, model: item.model.label, color: item.color, plate: item.plate,
      status: item.retiredAt ? 'retired' : eligibleVehicle(item) ? 'approved' : item.applications[0]?.status === 'rejected' ? 'rejected' : 'pending', reason: item.applications[0]?.review?.reason
    })) };
}

const loginFormat = { type: 'object', required: ['identifier', 'password', 'role'], properties: {
  identifier: { type: 'string' }, password: { type: 'string' }, role: { type: 'string', enum: ['passenger','driver','admin'] }
} };

@ApiTags('Accounts')
@Controller()
export class AccountsController {
  @Post('auth/register')
  async register(@Body() input: unknown) {
    const { password: plain, ...data } = parse(z.object({ email, phone, password, fullName: text(100), role: z.enum(['passenger','driver']) }).strict(), input);
    const user = await db.account.create({ data: { ...data, passwordHash: await bcrypt.hash(plain, 12) } });
    return { ...session(user.id), user: await profile(user.id) };
  }

  @ApiBody({ schema: loginFormat })
  @Post('auth/login')
  async login(@Body() input: unknown) {
    const data = parse(z.object({ identifier: text(254), password, role: z.enum(['passenger','driver','admin']) }), input);
    const identifier = data.identifier.toLowerCase().replace(/^09(?=\d{9}$)/, '+639');
    const user = await db.account.findFirst({ where: { OR: [{ email: identifier }, { phone: identifier }] } });
    const dummyHash = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.H9P7uxIA5.7CRwVyzkqdI2zCg95qeWa';
    const valid = await bcrypt.compare(data.password, user?.passwordHash || dummyHash);
    if (!user?.active || !valid || user.role !== data.role) throw new UnauthorizedException('Invalid credentials');
    return { ...session(user.id), user: await profile(user.id) };
  }

  @ApiBearerAuth()
  @Get('me')
  async get(@Req() req: Request) { return profile((await account(req)).id); }

  @ApiBearerAuth()
  @Patch('me')
  async update(@Req() req: Request, @Body() input: unknown) {
    const user = await account(req, 'passenger', 'driver');
    const data = parse(z.object({ fullName: text(100), email, phone, defaultPaymentMethod: z.enum(['Cash','Online']) }).partial().strict(), input);
    await db.account.update({ where: { id: user.id }, data });
    return profile(user.id);
  }

  @ApiBearerAuth()
  @Delete('me')
  async deactivate(@Req() req: Request) {
    const user = await account(req, 'passenger', 'driver');
    await atomic(async tx => {
      if (await tx.ride.count({ where: { OR: [{ passengerId: user.id }, { driverId: user.id }],
        status: { in: ['requested','accepted','arrived','ongoing'] } } })) conflict('Finish the active ride first');
      await tx.driverDocument.deleteMany({ where: { application: { motorcycle: { driverId: user.id } } } });
      await tx.account.update({ where: { id: user.id }, data: { active: false, online: false, email: user.id + '@inactive.invalid',
        phone: null, fullName: 'Deactivated account', latitude: null, longitude: null, locationAt: null, passwordHash: '' } });
    });
    return { deactivated: true };
  }

  @ApiBearerAuth()
  @Patch('driver/availability')
  async availability(@Req() req: Request, @Body() input: unknown) {
    const user = await account(req, 'driver');
    const data = parse(z.object({ online: z.boolean(), location: coordinates.optional() }), input);
    if (data.online && !data.location) throw new BadRequestException('Enable location before going online');
    await atomic(async tx => {
      const vehicles = await tx.motorcycle.findMany({ where: { driverId: user.id }, include: { applications: latest } });
      if (data.online && !vehicles.some(eligibleVehicle)) {
        throw new ForbiddenException('An approved motorcycle is required');
      }
      await tx.account.update({ where: { id: user.id }, data: { online: data.online,
        latitude: data.online ? data.location?.latitude : null, longitude: data.online ? data.location?.longitude : null,
        locationAt: data.online ? new Date() : null } });
    });
    return profile(user.id);
  }
}

