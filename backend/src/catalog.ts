import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { z } from 'zod';
import { latest } from './accounts';
import { account, atomic, conflict, db, missing, parse, text } from './support';

const vehicleInput = z.object({ model: text(100).transform(value => value.replace(/\s+/g, ' ').toUpperCase()), color: text(30) }).strict();
const modelInput = vehicleInput.pick({ model: true });
const plateInput = text(15).transform(value => value.toUpperCase().replace(/[\s-]/g, '')).pipe(z.string().regex(/^[A-Z0-9]{4,12}$/));
const vehicleRelations = { model: true, applications: latest };

@ApiTags('Motorcycles')
@ApiBearerAuth()
@Controller()
export class CatalogController {
  @Get('motorcycle-models')
  async models(@Req() req: Request) {
    await account(req);
    return db.motorcycleModel.findMany({ orderBy: { label: 'asc' } });
  }

  @Get('motorcycle-models/:id')
  async model(@Req() req: Request, @Param('id') id: string) {
    await account(req);
    return await db.motorcycleModel.findUnique({ where: { id } }) ?? missing();
  }

  @Post('motorcycle-models')
  async createModel(@Req() req: Request, @Body() body: unknown) {
    await account(req, 'admin');
    const { model: label } = parse(modelInput, body);
    return db.motorcycleModel.create({ data: { label } });
  }

  @Patch('motorcycle-models/:id')
  async updateModel(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    await account(req, 'admin');
    const { model: label } = parse(modelInput, body);
    return atomic(async tx => {
      if (!await tx.motorcycleModel.findUnique({ where: { id } })) missing();
      if (await tx.motorcycle.count({ where: { modelId: id } })) conflict('Create a new catalog entry to preserve the label of registered motorcycles');
      return tx.motorcycleModel.update({ where: { id }, data: { label } });
    });
  }

  @Delete('motorcycle-models/:id')
  async deleteModel(@Req() req: Request, @Param('id') id: string) {
    await account(req, 'admin');
    await atomic(async tx => {
      if (!await tx.motorcycleModel.findUnique({ where: { id } })) missing();
      if (await tx.motorcycle.count({ where: { modelId: id } })) conflict('This model is referenced by a motorcycle');
      await tx.motorcycleModel.delete({ where: { id } });
    });
    return { deleted: true };
  }

  @Post('motorcycles')
  async createVehicle(@Req() req: Request, @Body() body: unknown) {
    const driver = await account(req, 'driver');
    const { model, color, plate } = parse(vehicleInput.extend({ plate: plateInput }), body);
    return db.motorcycle.create({ data: {
      driver: { connect: { id: driver.id } }, model: { connectOrCreate: { where: { label: model }, create: { label: model } } },
      color, plate
    }, include: vehicleRelations });
  }

  @Get('motorcycles')
  async vehicles(@Req() req: Request) {
    const driver = await account(req, 'driver');
    return db.motorcycle.findMany({ where: { driverId: driver.id }, include: vehicleRelations, orderBy: { id: 'asc' } });
  }

  @Get('motorcycles/:id')
  async vehicle(@Req() req: Request, @Param('id') id: string) {
    const driver = await account(req, 'driver');
    return await db.motorcycle.findFirst({ where: { id, driverId: driver.id }, include: vehicleRelations }) ?? missing();
  }

  @Patch('motorcycles/:id')
  async updateVehicle(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const driver = await account(req, 'driver');
    const { model, color, plate } = parse(vehicleInput.extend({ plate: plateInput }).partial().refine(value => Object.keys(value).length > 0), body);
    return atomic(async tx => {
      const vehicle = await tx.motorcycle.findFirst({ where: { id, driverId: driver.id }, include: vehicleRelations });
      if (!vehicle) missing();
      if (vehicle.retiredAt) conflict('This motorcycle has been retired');
      if (vehicle.applications[0]?.status === 'pending' && !vehicle.applications[0].withdrawnAt) conflict('Withdraw the pending application before editing');
      if (plate && plate !== vehicle.plate && vehicle.applications.length) conflict('Register the corrected plate with new evidence to preserve review history');
      if (await tx.ride.count({ where: { motorcycleId: id, status: { in: ['accepted','arrived','ongoing'] } } })) conflict('Finish the active ride first');
      const modelChanged = model !== undefined && model !== vehicle.model.label;
      const changed = modelChanged || (color !== undefined && color !== vehicle.color) || (plate !== undefined && plate !== vehicle.plate);
      if (!changed) return vehicle;
      const catalog = modelChanged ? await tx.motorcycleModel.upsert({ where: { label: model! }, update: {}, create: { label: model! } }) : vehicle.model;
      await tx.account.update({ where: { id: driver.id }, data: { online: false, latitude: null, longitude: null, locationAt: null } });
      return tx.motorcycle.update({ where: { id }, data: { modelId: catalog.id, color, plate, needsReview: true }, include: vehicleRelations });
    });
  }

  @Delete('motorcycles/:id')
  async retireVehicle(@Req() req: Request, @Param('id') id: string) {
    const driver = await account(req, 'driver');
    await atomic(async tx => {
      const vehicle = await tx.motorcycle.findFirst({ where: { id, driverId: driver.id } });
      if (!vehicle) missing();
      if (vehicle.retiredAt) return;
      if (await tx.ride.count({ where: { motorcycleId: id, status: { in: ['accepted','arrived','ongoing'] } } })) conflict('Finish the active ride first');
      await tx.driverDocument.deleteMany({ where: { application: { motorcycleId: id, status: 'pending', withdrawnAt: null } } });
      await tx.driverApplication.updateMany({ where: { motorcycleId: id, status: 'pending', withdrawnAt: null }, data: { withdrawnAt: new Date() } });
      await tx.motorcycle.update({ where: { id }, data: { retiredAt: new Date() } });
      await tx.account.update({ where: { id: driver.id }, data: { online: false, latitude: null, longitude: null, locationAt: null } });
    });
    return { retired: true };
  }
}

