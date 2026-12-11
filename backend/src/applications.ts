import { Body, CanActivate, Controller, Delete, ExecutionContext, Get, Injectable, Param, Post, Put, Req, Res, UploadedFile, UploadedFiles, UseGuards, UseInterceptors, UnsupportedMediaTypeException } from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { z } from 'zod';
import { account, atomic, conflict, db, missing, parse, text } from './support';

const kinds = ['license','registration','clearance'];
const maxFileSize = 5 * 1024 * 1024;
const includes = { motorcycle: { include: { model: true, driver: { select: { fullName: true, email: true, phone: true } } } },
  review: true, documents: { select: { id: true, kind: true, mime: true } } };
export const reasons = ['EXPIRED_LICENSE','WRONG_LICENSE_CLASS','IDENTITY_MISMATCH','PLATE_MISMATCH','REGISTRATION_MISMATCH','INVALID_CLEARANCE','UNREADABLE_DOCUMENT','OTHER'];

function evidence(kind: string, file: Express.Multer.File | undefined) {
  if (!file) throw new UnsupportedMediaTypeException('Required document missing: ' + kind);
  const content = file.buffer;
  const mime = content.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf'
    : content.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
    : content.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg' : null;
  if (!mime || file.mimetype !== mime) throw new UnsupportedMediaTypeException('Upload PDF, JPEG or PNG for ' + kind);
  return { kind, mime, content: new Uint8Array(content) };
}

@Injectable()
class DriverUploadGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    await account(context.switchToHttp().getRequest<Request>(), 'driver');
    return true;
  }
}

@ApiTags('Verification')
@ApiBearerAuth()
@Controller()
export class ApplicationsController {
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['model','plate','color',...kinds], properties: {
    model: { type: 'string' }, plate: { type: 'string' }, color: { type: 'string' },
    ...Object.fromEntries(kinds.map(key => [key, { type: 'string', format: 'binary' }]))
  } } })
  @UseGuards(DriverUploadGuard)
  @UseInterceptors(FileFieldsInterceptor(kinds.map(name => ({ name, maxCount: 1 })), { limits: { fileSize: maxFileSize, files: 3, fields: 3, fieldSize: 1024 } }))
  @Post('driver/applications')
  async submit(@Req() req: Request, @Body() input: unknown, @UploadedFiles() files: Record<string, Express.Multer.File[]>) {
    const user = await account(req, 'driver');
    const data = parse(z.object({ model: text(100), color: text(30), plate: text(15).transform(value => value.toUpperCase().replace(/[\s-]/g, '')).pipe(z.string().regex(/^[A-Z0-9]{4,12}$/)) }), input);
    const documents = kinds.map(kind => evidence(kind, files?.[kind]?.[0]));
    return atomic(async tx => {
      const previous = await tx.motorcycle.findUnique({ where: { plate: data.plate }, include: {
        applications: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 }
      } });
      if (previous && previous.driverId !== user.id) conflict('Plate already registered');
      if (previous?.retiredAt) conflict('This motorcycle has been retired');
      const last = previous?.applications[0];
      if (last && !last.withdrawnAt && (last.status === 'pending' || (last.status === 'approved' && !previous?.needsReview))) {
        conflict('This motorcycle is already under review or approved');
      }
      const label = data.model.replace(/\s+/g, ' ').toUpperCase();
      const model = await tx.motorcycleModel.upsert({ where: { label }, update: {}, create: { label } });
      const vehicle = previous
        ? await tx.motorcycle.update({ where: { id: previous.id }, data: { modelId: model.id, color: data.color, needsReview: true } })
        : await tx.motorcycle.create({ data: { driverId: user.id, plate: data.plate, modelId: model.id, color: data.color } });
      return tx.driverApplication.create({ data: { motorcycleId: vehicle.id, vehicleSnapshot: { model: label, color: data.color, plate: data.plate }, documents: { create: documents } }, include: includes });
    });
  }

  @Get('driver/applications')
  async mine(@Req() req: Request) {
    const user = await account(req, 'driver');
    return db.driverApplication.findMany({ where: { motorcycle: { driverId: user.id } }, include: includes, orderBy: { createdAt: 'desc' } });
  }

  @Get('driver/applications/:id')
  async detail(@Req() req: Request, @Param('id') id: string) {
    const user = await account(req, 'driver', 'admin');
    return await db.driverApplication.findFirst({ where: {
      id, ...(user.role === 'driver' ? { motorcycle: { driverId: user.id } } : {})
    }, include: includes }) ?? missing();
  }

  @Put('driver/applications/:id/documents/:kind')
  @UseGuards(DriverUploadGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxFileSize, files: 1, fields: 0 } }))
  async replaceDocument(@Req() req: Request, @Param('id') id: string, @Param('kind') kind: string, @UploadedFile() file: Express.Multer.File) {
    const user = await account(req, 'driver');
    const category = parse(z.enum(['license','registration','clearance']), kind);
    const replacement = evidence(category, file);
    return atomic(async tx => {
      const application = await tx.driverApplication.findFirst({ where: { id, motorcycle: { driverId: user.id } } });
      if (!application) missing();
      if (application.status !== 'pending' || application.withdrawnAt) conflict('Only a pending application can be edited');
      return tx.driverDocument.update({
        where: { applicationId_kind: { applicationId: id, kind: category } },
        data: replacement, select: { id: true, kind: true, mime: true }
      });
    });
  }

  @Delete('driver/applications/:id')
  async withdraw(@Req() req: Request, @Param('id') id: string) {
    const user = await account(req, 'driver');
    return atomic(async tx => {
      const application = await tx.driverApplication.findFirst({ where: { id, motorcycle: { driverId: user.id } } });
      if (!application) missing();
      if (application.status !== 'pending') conflict('The review decision must be retained');
      if (!application.withdrawnAt) {
        await tx.driverApplication.update({ where: { id }, data: { withdrawnAt: new Date() } });
        await tx.driverDocument.deleteMany({ where: { applicationId: id } });
      }
      return { withdrawn: true };
    });
  }

  @Get('admin/applications')
  async queue(@Req() req: Request) {
    await account(req, 'admin');
    return db.driverApplication.findMany({ where: { status: 'pending', withdrawnAt: null, motorcycle: { retiredAt: null, driver: { active: true } } }, include: includes, orderBy: { createdAt: 'asc' }, take: 100 });
  }

  @Get('verification/documents/:id')
  async document(@Req() req: Request, @Res() res: Response, @Param('id') id: string) {
    const user = await account(req, 'driver', 'admin');
    const file = await db.driverDocument.findFirst({ where: { id, ...(user.role === 'driver' ? { application: { motorcycle: { driverId: user.id } } } : {}) } });
    if (!file) missing();
    res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': 'attachment; filename="' + file.kind + '.' + (file.mime === 'application/pdf' ? 'pdf' : file.mime.split('/')[1]) + '"' });
    res.type(file.mime).send(Buffer.from(file.content));
  }

  @ApiBody({ schema: { type: 'object', required: ['decision'], properties: {
    decision: { type: 'string', enum: ['approved','rejected'] },
    reasonCode: { type: 'string', enum: reasons }, details: { type: 'string' }
  } } })
  @Post('admin/applications/:id/review')
  async review(@Req() req: Request, @Param('id') id: string, @Body() input: unknown) {
    const user = await account(req, 'admin');
    const data = parse(z.object({ decision: z.enum(['approved','rejected']), reasonCode: z.string().optional(), details: text(500).optional() })
      .refine(value => value.decision === 'approved' || (reasons.includes(value.reasonCode || '') && !!value.details), 'A valid reason and explanation are required for rejection'), input);
    return atomic(async tx => {
      const record = await tx.driverApplication.findUnique({ where: { id }, include: { motorcycle: { include: { driver: true } } } });
      if (!record) missing();
      if (record.status !== 'pending' || record.withdrawnAt || record.motorcycle.retiredAt || !record.motorcycle.driver.active) {
        conflict('This application is no longer open for review');
      }
      await tx.motorcycle.update({ where: { id: record.motorcycleId }, data: { needsReview: data.decision !== 'approved' } });
      return tx.driverApplication.update({ where: { id }, data: { status: data.decision,
        review: { create: { adminId: user.id, decision: data.decision,
          reason: data.decision === 'rejected' ? data.reasonCode + ': ' + data.details : null } } }, include: includes });
    });
  }
}

