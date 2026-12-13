import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma, RideStatus } from '@prisma/client';
import { Request } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { eligibleVehicle, latest } from './accounts';
import { account, atomic, conflict, db, distanceBetween, missing, parse, place, secret, text } from './support';

import { assertCanStart, recordCancellation } from './restrictions';

const active: RideStatus[] = ['requested','accepted','arrived','ongoing'];
const includes = {
  passenger: { select: { fullName: true, phone: true } }, driver: { select: { fullName: true, locationAt: true, latitude: true, longitude: true } },
  motorcycle: { include: { model: true } }, feedback: true, payment: true
};
type Trip = Prisma.RideGetPayload<{ include: typeof includes }>;
function view(ride: Trip, rating: number | null = null) {
  const pickup = ride.pickup as z.infer<typeof place>;
  const destination = ride.destination as z.infer<typeof place>;
  const driver = ride.driver;
  const location = driver && driver.latitude !== null && driver.longitude !== null && driver.locationAt &&
    Date.now() - driver.locationAt.getTime() < 120000 ? { latitude: driver.latitude, longitude: driver.longitude } : null;
  const estimatedFare = ride.fareCentavos / 100;
  return { id: ride.id, createdAt: ride.createdAt, acceptedAt: ride.acceptedAt, arrivedAt: ride.arrivedAt,
    pickup, destination, routePoints: ride.routePoints, distanceMeters: ride.distanceMeters, estimatedFare,
    paymentMethod: ride.paymentMethod, paymentStatus: ride.payment?.status || 'UNPAID', status: ride.status,
    cancelledBy: ride.cancelledBy, cancellationReason: ride.cancellationReason, rating: ride.feedback?.rating ?? null,
    feedback: ride.feedback?.text || '', remainingDistanceMeters: ride.status === 'ongoing' && location ? Math.round(distanceBetween(location,destination)) : null,
    driver: driver && ride.motorcycle ? { name: driver.fullName, vehicle: ride.motorcycle.model.label, plate: ride.motorcycle.plate, rating,
      etaMinutes: location ? Math.ceil(distanceBetween(location,pickup) / 350) : null } : null,
    request: { id: ride.id, passenger: ride.passenger.fullName, passengerPhone: ride.driverId ? ride.passenger.phone : null,
      initials: ride.passenger.fullName.split(/\s+/).slice(0,2).map(part => part[0]).join(''), avatarTone: '#E8ECEB',
      pickupName: pickup.label, destinationName: destination.label, pickup: [pickup.latitude,pickup.longitude],
      destination: [destination.latitude,destination.longitude], distanceKm: ride.distanceMeters / 1000,
      estimatedFare, receivedAt: ride.createdAt, paymentMethod: ride.paymentMethod, passengerRideId: ride.id,
      paymentStatus: ride.payment?.status || 'UNPAID', status: ride.status, acceptedAt: ride.acceptedAt, arrivedAt: ride.arrivedAt } };
}
async function visible(id: string, userId: string) {
  const trip = await db.ride.findFirst({ where: { id, OR: [{ passengerId: userId },{ driverId: userId }] }, include: includes });
  if (!trip) missing();
  const aggregate = trip.driverId ? await db.rideFeedback.aggregate({ where: { ride: { driverId: trip.driverId } }, _avg: { rating: true } }) : null;
  return view(trip, aggregate?._avg.rating ?? null);
}

const timeout = () => new Date(Date.now() - Number(process.env.REQUEST_TIMEOUT_SECONDS || 300) * 1000);
export async function expireRequests() {
  const stale = await db.ride.findMany({ where: { status: 'requested', createdAt: { lte: timeout() } }, select: { id: true }, take: 200 });
  for (const { id } of stale) {
    await atomic(async tx => {
      const result = await tx.ride.updateMany({ where: { id, status: 'requested' },
        data: { status: 'cancelled', cancelledBy: 'system', cancellationReason: 'No driver accepted before the request expired' } });
      if (result.count) await tx.rideEvent.create({ data: { rideId: id, status: 'cancelled' } });
    });
  }
}

@ApiTags('Rides')
@ApiBearerAuth()
@Controller('rides')
export class RidesController {
  @Post('fare-estimate')
  async quote(@Req() req: Request, @Body() input: unknown) {
    const user = await account(req, 'passenger');
    const { pickup, destination } = parse(z.object({ pickup: place, destination: place }), input);
    const direct = distanceBetween(pickup, destination);
    if (direct < 20 || direct > 100000) throw new BadRequestException('Pickup and destination must be 20 meters to 100 kilometers apart');
    const pair = [pickup,destination].map(point => point.longitude + ',' + point.latitude).join(';');
    const base = process.env.ROUTING_URL || 'https://router.project-osrm.org';
    try {
      const response = await fetch(base.replace(/\/$/, '') + '/route/v1/driving/' + pair + '?overview=simplified&geometries=geojson', { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error();
      const data = await response.json();
      const route = data.routes?.[0];
      const distanceMeters = Math.round(route?.distance);
      if (!Number.isFinite(distanceMeters) || distanceMeters <= 0 || distanceMeters > 300000 ||
          !Array.isArray(route.geometry?.coordinates) || route.geometry.coordinates.length < 2) throw new Error();
      const remaining = Math.max(0, distanceMeters - 2000);
      const fareCentavos = 5000 + Math.min(remaining,7000) + Math.round(Math.max(0,remaining-7000)*1.5);
      const trip = { pickup, destination, distanceMeters, fareCentavos,
        routePoints: route.geometry.coordinates.map(([lon,lat]: number[]) => [lat,lon]) };
      return { ...trip, estimatedFare: fareCentavos / 100,
        quote: jwt.sign(trip, secret(), { expiresIn: '5m', subject: user.id, audience: 'sakay-quote' }) };
    } catch {
      throw new ServiceUnavailableException('A road route is temporarily unavailable. Try again.');
    }
  }

  @Post()
  async book(@Req() req: Request, @Body() input: unknown) {
    const user = await account(req, 'passenger');
    const { quote, requestKey, paymentMethod } = parse(z.object({ quote: text(120000), requestKey: z.string().uuid(), paymentMethod: z.enum(['Cash','Online']) }), input);
    const previous = await db.ride.findUnique({ where: { passengerId_requestKey: { passengerId: user.id, requestKey } } });
    if (previous) return visible(previous.id,user.id);
    let values: Pick<Prisma.RideCreateInput,'pickup'|'destination'|'routePoints'|'distanceMeters'|'fareCentavos'>;
    try {
      const verified = jwt.verify(quote, secret(), { algorithms: ['HS256'], subject: user.id, audience: 'sakay-quote' });
      if (typeof verified === 'string') throw new Error();
      values = { pickup: verified.pickup, destination: verified.destination, routePoints: verified.routePoints,
        distanceMeters: verified.distanceMeters, fareCentavos: verified.fareCentavos };
    } catch { throw new BadRequestException('Fare quote expired or invalid. Request a new quote.'); }
    const id = await atomic(async tx => {
      const existing = await tx.ride.findUnique({ where: { passengerId_requestKey: { passengerId: user.id, requestKey } } });
      if (existing) return existing.id;
      await assertCanStart(tx, user.id);
      if (await tx.ride.count({ where: { passengerId: user.id, status: { in: active } } })) conflict('You already have an active ride');
      const trip = await tx.ride.create({ data: { ...values, requestKey, passengerId: user.id, paymentMethod,
        events: { create: { status: 'requested', actorId: user.id } } } });
      return trip.id;
    });
    return visible(id,user.id);
  }

  @Get()
  async list(@Req() req: Request) {
    const user = await account(req,'passenger','driver');
    const trips = await db.ride.findMany({ where: user.role === 'driver' ? { driverId: user.id } : { passengerId: user.id },
      orderBy: { createdAt: 'desc' }, include: includes, take: 100 });
    return trips.map(trip => view(trip));
  }

  @Get('available')
  async available(@Req() req: Request) {
    const driver = await account(req,'driver');
    if (await db.cancellation.findFirst({ where: { actorId: driver.id, holdUntil: { gt: new Date() } } })) return [];
    if (!driver.online || driver.latitude === null || driver.longitude === null || !driver.locationAt ||
        Date.now() - driver.locationAt.getTime() >= 120000) return [];
    const point = { latitude: driver.latitude, longitude: driver.longitude };
    const trips = await db.ride.findMany({ where: { status: 'requested', createdAt: { gt: timeout() } }, include: includes });
    return trips.map(ride => ({ ride, distance: distanceBetween(ride.pickup as z.infer<typeof place>, point) }))
      .filter(item => item.distance <= 10000).sort((a,b) => a.distance-b.distance).slice(0,50).map(item => view(item.ride).request);
  }

  @Get(':id')
  async detail(@Req() req: Request, @Param('id') id: string) {
    return visible(id, (await account(req,'passenger','driver')).id);
  }

  @Get(':id/status-history')
  async history(@Req() req: Request, @Param('id') id: string) {
    await visible(id, (await account(req,'passenger','driver')).id);
    return db.rideEvent.findMany({ where: { rideId: id }, orderBy: { createdAt: 'asc' }, select: { status: true, createdAt: true } });
  }

  @Patch(':id/status')
  async status(@Req() req: Request, @Param('id') id: string, @Body() input: unknown, passengerOnly = false) {
    const user = await account(req,...(passengerOnly ? ['passenger'] as const : ['passenger','driver'] as const));
    const data = parse(z.object({ status: z.enum(['accepted','arrived','ongoing','completed','cancelled']),
      reason: text(300).optional(), motorcycleId: z.string().uuid().optional() }), input);
    await atomic(async tx => {
      const trip = await tx.ride.findUnique({ where: { id } });
      if (!trip) missing();
      const update: Prisma.RideUncheckedUpdateManyInput = { status: data.status };
      if (data.status === 'accepted') {
        if (user.role !== 'driver') throw new ForbiddenException();
        await assertCanStart(tx, user.id);
        if (trip.status !== 'requested' || trip.createdAt <= timeout()) conflict('This request is no longer available');
        const driver = await tx.account.findUniqueOrThrow({ where: { id: user.id } });
        if (!driver.active || !driver.online || driver.latitude === null || driver.longitude === null ||
          !driver.locationAt || Date.now() - driver.locationAt.getTime() >= 120000) throw new ForbiddenException('Go online and update location');
        if (distanceBetween(trip.pickup as z.infer<typeof place>, { latitude: driver.latitude, longitude: driver.longitude }) > 10000) throw new ForbiddenException('Pickup is outside your dispatch area');
        const vehicles = await tx.motorcycle.findMany({ where: { driverId: user.id, id: data.motorcycleId }, include: { applications: latest }, orderBy: { id: 'asc' } });
        const vehicle = vehicles.find(eligibleVehicle);
        if (!vehicle) throw new ForbiddenException('An approved motorcycle is required');
        if (await tx.ride.count({ where: { driverId: user.id, OR: [
          { status: { in: active } }, { status: 'completed', payment: { is: { status: { not: 'PAID' } } } }
        ] } })) conflict('Resolve your current ride first');
        Object.assign(update, { driverId: user.id, motorcycleId: vehicle.id, acceptedAt: new Date() });
      } else if (data.status === 'cancelled') {
        if (user.id !== trip.passengerId && user.id !== trip.driverId) missing();
        if (!data.reason) throw new BadRequestException('A cancellation reason is required');
        if (!['requested','accepted','arrived'].includes(trip.status)) conflict('The ride can only be cancelled before it starts');
        if (data.reason.toLowerCase() === 'passenger no-show' && (
          user.role !== 'driver' || trip.status !== 'arrived' || !trip.arrivedAt || Date.now() - trip.arrivedAt.getTime() < 300000
        )) conflict('Report a passenger no-show only after waiting five minutes at pickup');
        Object.assign(update, { cancelledBy: user.role, cancellationReason: data.reason });
      } else {
        if (user.id !== trip.driverId || user.role !== 'driver') missing();
        const expected = { arrived: 'accepted', ongoing: 'arrived', completed: 'ongoing' };
        if (trip.status !== expected[data.status]) conflict('Invalid ride transition');
        if (data.status === 'arrived') update.arrivedAt = new Date();
      }
      const result = await tx.ride.updateMany({ where: { id, status: trip.status }, data: update });
      if (result.count !== 1) conflict('Ride already changed');
      await tx.rideEvent.create({ data: { rideId: id, status: data.status, actorId: user.id } });
      if (data.status === 'cancelled' && trip.acceptedAt && data.reason?.toLowerCase() !== 'passenger no-show') {
        await recordCancellation(tx, id, user.id, data.reason === 'Safety concern');
      }
      if (data.status === 'completed') await tx.ridePayment.create({ data: { rideId: id, status: trip.paymentMethod === 'Cash' ? 'PENDING' : 'UNPAID' } });
    });
    return visible(id,user.id);
  }

  @Patch(':id')
  async amend(@Req() req: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await account(req,'passenger');
    const { paymentMethod } = parse(z.object({ paymentMethod: z.enum(['Cash','Online']) }).strict(), input);
    await atomic(async tx => {
      const ride = await tx.ride.findFirst({ where: { id, passengerId: user.id } });
      if (!ride) missing();
      const update = await tx.ride.updateMany({ where: { id, status: 'requested', createdAt: { gt: timeout() } }, data: { paymentMethod } });
      if (!update.count) conflict('Only open ride requests can be amended');
    });
    return visible(id,user.id);
  }

  @Delete(':id')
  async cancel(@Req() req: Request, @Param('id') id: string) {
    return this.status(req,id,{ status: 'cancelled', reason: 'Cancelled by passenger' }, true);
  }

  @Get(':id/payment')
  async getPayment(@Req() req: Request, @Param('id') id: string) {
    const user = await account(req,'passenger','driver');
    const trip = await visible(id,user.id);
    return { rideId: trip.id, method: trip.paymentMethod, status: trip.paymentStatus, amount: trip.estimatedFare };
  }

  @Get(':id/feedback')
  async getFeedback(@Req() req: Request, @Param('id') id: string) {
    const user = await account(req,'passenger','driver');
    const trip = await visible(id,user.id);
    if (trip.rating === null) missing();
    return { rideId: trip.id, rating: trip.rating, text: trip.feedback };
  }

  @Delete(':id/feedback')
  async removeFeedback(@Req() req: Request, @Param('id') id: string) {
    const user = await account(req,'passenger');
    const result = await db.rideFeedback.deleteMany({ where: { rideId: id, ride: { passengerId: user.id } } });
    if (!result.count) missing();
    return { deleted: true };
  }

  @Post(':id/payment')
  async pay(@Req() req: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await account(req,'passenger','driver');
    const action = parse(z.object({ action: z.enum(['confirm-cash','simulate-success','simulate-failure']) }), input).action;
    await atomic(async tx => {
      const trip = await tx.ride.findUnique({ where: { id }, include: { payment: true } });
      if (!trip || (trip.passengerId !== user.id && trip.driverId !== user.id)) missing();
      if (action === 'confirm-cash' ? (trip.driverId !== user.id || trip.paymentMethod !== 'Cash')
        : (trip.passengerId !== user.id || trip.paymentMethod !== 'Online')) throw new ForbiddenException();
      if (trip.status !== 'completed' || !trip.payment) conflict('Complete the ride first');
      if (trip.payment.status === 'PAID') return;
      const status = action === 'simulate-failure' ? 'FAILED' : 'PAID';
      await tx.ridePayment.update({ where: { rideId: id }, data: { status, paidAt: status === 'PAID' ? new Date() : null } });
    });
    return visible(id,user.id);
  }

  @Patch(':id/feedback')
  async editFeedback(@Req() req: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await account(req,'passenger');
    const data = parse(z.object({ rating: z.number().int().min(1).max(5), text: z.string().trim().max(1000) }).partial()
      .strict().refine(value => Object.keys(value).length > 0), input);
    const result = await db.rideFeedback.updateMany({ where: { rideId: id, ride: { passengerId: user.id } }, data });
    if (!result.count) missing();
    return visible(id,user.id);
  }

  @Post(':id/feedback')
  async feedback(@Req() req: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await account(req,'passenger');
    const data = parse(z.object({ rating: z.number().int().min(1).max(5), text: z.string().trim().max(1000) }), input);
    const trip = await db.ride.findFirst({ where: { id, passengerId: user.id }, include: { payment: true } });
    if (!trip) missing();
    if (trip.payment?.status !== 'PAID') conflict('Payment must be confirmed before submitting feedback');
    await db.rideFeedback.upsert({ where: { rideId: id }, create: { rideId: id, ...data }, update: data });
    return visible(id,user.id);
  }
}

