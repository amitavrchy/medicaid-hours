import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Header, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { createHmac } from 'crypto';
import type { Request } from 'express';
import { env } from '../app.env';
import { AuditService } from '../platform/audit.service';
import { Actor, CurrentUser, Public, Roles } from '../platform/context';
import { decryptText, encryptText, safeEqual } from '../platform/crypto';
import { FileService, MAX_FILE_BYTES } from '../platform/files';
import { logLine } from '../platform/http';
import { OcrService } from '../platform/ocr';
import { PrismaService } from '../platform/prisma.service';
import { explainLetter } from '../rules/letters';
import { readPayslip } from '../rules/payslip';
import { EXEMPTIONS, STATES, stateRules } from '../rules/states';
import { ActivityDto, BulkRemindDto, DocumentMetaDto, ExemptionDto, ExemptionStatusDto, LetterDto, ListQueryDto, MemberDto, MemberPatchDto, MyPatchDto, NoteDto, PacketDto, ReviewDto, SubmissionDto } from './members.dto';
import { MembersService } from './members.service';

const upload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }));
/** Staff address a member by id. Members use "me" and can only ever reach themselves. */
class MemberRef { transform(v: string) { if (v !== 'me' && !/^[0-9a-f-]{36}$/i.test(v)) throw new BadRequestException('Invalid member id'); return v; } }

@Controller('v1')
export class MembersController {
  constructor(private members: MembersService) {}
  @Public() @Get('rules') rules() { return { states: Object.values(STATES), exemptions: EXEMPTIONS }; }

  @Roles('STAFF', 'ORG_ADMIN') @Get('members') list(@CurrentUser() u: Actor, @Query() q: ListQueryDto) { return this.members.list(u, q); }
  @Roles('STAFF', 'ORG_ADMIN') @Post('members') create(@CurrentUser() u: Actor, @Body() dto: MemberDto) { return this.members.create(u, dto); }
  @Roles('STAFF', 'ORG_ADMIN') @Get('members.csv') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="members.csv"') csv(@CurrentUser() u: Actor) { return this.members.csv(u); }
  @Roles('STAFF', 'ORG_ADMIN') @HttpCode(200) @Post('members/remind') remind(@CurrentUser() u: Actor, @Body() dto: BulkRemindDto) { return this.members.remindNow(u, dto.memberIds); }
  @Roles('ORG_ADMIN') @Get('reports/outcomes') report(@CurrentUser() u: Actor) { return this.members.report(u); }

  @Get('members/:id') async get(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string) { return this.members.detail(await this.members.find(u, id)); }
  @Roles('MEMBER') @Patch('members/me') mine(@CurrentUser() u: Actor, @Body() dto: MyPatchDto) { return this.members.update(u, 'me', dto); }
  @Roles('STAFF', 'ORG_ADMIN') @Patch('members/:id') update(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberPatchDto) { return this.members.update(u, id, dto); }
  @Post('members/:id/activities') activity(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @Body() dto: ActivityDto) { return this.members.addActivity(u, id, dto); }
  @Delete('members/:id/activities/:aid') removeActivity(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @Param('aid', ParseUUIDPipe) aid: string) { return this.members.removeActivity(u, id, aid); }
  @Post('members/:id/exemptions') exemption(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @Body() dto: ExemptionDto) { return this.members.addExemption(u, id, dto); }
  @Roles('STAFF', 'ORG_ADMIN') @Patch('members/:id/exemptions/:eid') setExemption(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('eid', ParseUUIDPipe) eid: string, @Body() dto: ExemptionStatusDto) { return this.members.setExemption(u, id, eid, dto.status); }
  @Get('members/:id/messages') messages(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string) { return this.members.messages(u, id); }
  @Get('members/:id/submissions') submissions(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string) { return this.members.submissions(u, id); }
  @Post('members/:id/submissions') packet(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @Body() dto: PacketDto) { return this.members.packet(u, id, dto.months); }
  @Patch('members/:id/submissions/:sid') setSubmission(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @Param('sid', ParseUUIDPipe) sid: string, @Body() dto: SubmissionDto) { return this.members.setSubmission(u, id, sid, dto); }
  @HttpCode(200) @Post('letters/explain') letter(@CurrentUser() _u: Actor, @Body() dto: LetterDto) { return explainLetter(dto.text, stateRules('NE')); }
}

@Controller('v1')
export class DocumentsController {
  constructor(private db: PrismaService, private members: MembersService, private files: FileService, private ocr: OcrService, private audit: AuditService) {}
  private view(d: any) { const { extractedEnc, ...rest } = d; return { ...rest, extracted: extractedEnc ? JSON.parse(decryptText(extractedEnc)) : null }; }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('members/:id/documents') @upload() async add(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @UploadedFile() file: Express.Multer.File, @Body() meta: DocumentMetaDto) {
    const m = await this.members.find(u, id, 'member.opened_for_edit');
    if (!file) throw new BadRequestException('Choose a file to upload');
    const saved = await this.files.save({ orgId: m.orgId, userId: u.id }, file.originalname, file.buffer);
    const readable = saved.mime.startsWith('image/') && ['payslip', 'state_letter'].includes(meta.kind);
    const d = await this.db.document.create({ data: { memberId: m.id, fileId: saved.id, kind: meta.kind, month: meta.month, ocrStatus: readable ? 'pending' : 'manual' } });
    await this.audit.log(u, 'document.uploaded', 'Document', d.id, { kind: meta.kind }, undefined, m.orgId);
    if (readable) void this.scan(d.id, meta.kind, m.stateCode, file.buffer);
    return this.view(d);
  }
  private async scan(id: string, kind: string, state: string, image: Buffer) {
    try {
      const text = await this.ocr.read(image);
      const found = kind === 'payslip' ? readPayslip(text) : explainLetter(text, stateRules(state));
      await this.db.document.update({ where: { id }, data: { ocrStatus: 'done', extractedEnc: encryptText(JSON.stringify(found)) } });
    } catch { logLine('error', 'ocr_failed', { id }); await this.db.document.updateMany({ where: { id }, data: { ocrStatus: 'failed' } }).catch(() => {}); }
  }
  @Get('members/:id/documents') async list(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string) {
    const m = await this.members.find(u, id);
    return (await this.db.document.findMany({ where: { memberId: m.id }, orderBy: { createdAt: 'desc' } })).map((d) => this.view(d));
  }
  @Get('members/:id/documents/:did') async get(@CurrentUser() u: Actor, @Param('id', MemberRef) id: string, @Param('did', ParseUUIDPipe) did: string) {
    const m = await this.members.find(u, id, 'document.opened');
    const d = await this.db.document.findFirst({ where: { id: did, memberId: m.id } });
    if (!d) throw new NotFoundException('Document not found');
    return { ...this.view(d), url: this.files.signedUrl(d.fileId) };
  }
  @Roles('STAFF', 'ORG_ADMIN') @Get('review-queue') async queue(@CurrentUser() u: Actor) {
    const rows = await this.db.document.findMany({ where: { status: 'pending', member: this.members.scope(u) }, include: { member: { select: { id: true, displayName: true } } }, orderBy: { createdAt: 'asc' }, take: 100 });
    await this.audit.log(u, 'document.queue_viewed', 'Document', null, { count: rows.length });
    return rows.map((d) => this.view(d));
  }
  @Roles('STAFF', 'ORG_ADMIN') @Patch('members/:id/documents/:did/review') async review(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Param('did', ParseUUIDPipe) did: string, @Body() dto: ReviewDto) {
    const m = await this.members.find(u, id, 'member.opened_for_edit');
    if (dto.status === 'rejected' && !dto.note) throw new BadRequestException('Tell the member what to fix');
    if (!(await this.db.document.updateMany({ where: { id: did, memberId: m.id }, data: { status: dto.status, reviewNote: dto.note ?? null, reviewedById: u.id, reviewedAt: new Date() } })).count) throw new NotFoundException('Document not found');
    await this.audit.log(u, `document.${dto.status}`, 'Document', did);
    return this.view(await this.db.document.findUniqueOrThrow({ where: { id: did } }));
  }
  @Roles('STAFF', 'ORG_ADMIN') @Get('members/:id/notes') async notes(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const m = await this.members.find(u, id, 'note.viewed');
    return (await this.db.note.findMany({ where: { memberId: m.id }, orderBy: { createdAt: 'desc' } })).map((n) => ({ id: n.id, authorId: n.authorId, createdAt: n.createdAt, body: decryptText(n.bodyEnc) }));
  }
  @Roles('STAFF', 'ORG_ADMIN') @Post('members/:id/notes') async addNote(@CurrentUser() u: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    const m = await this.members.find(u, id, 'member.opened_for_edit');
    const n = await this.db.note.create({ data: { memberId: m.id, authorId: u.id, bodyEnc: encryptText(dto.body) } });
    await this.audit.log(u, 'note.added', 'Note', n.id);
    return { id: n.id, authorId: n.authorId, createdAt: n.createdAt, body: dto.body };
  }
  @Roles('ORG_ADMIN') @Get('audit') async log(@CurrentUser() u: Actor, @Query('entityId') entityId?: string) {
    const rows = await this.db.auditLog.findMany({ where: { orgId: u.orgId!, ...(entityId ? { entityId } : {}) }, orderBy: { id: 'desc' }, take: 200 });
    const names = new Map((await this.db.user.findMany({ where: { id: { in: rows.map((r) => r.actorId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return rows.map((r) => ({ ...r, id: String(r.id), actorName: r.actorId ? names.get(r.actorId) ?? 'Removed user' : 'System' }));
  }
}

/** Twilio signs the public URL plus the sorted form fields. */
export function twilioSignature(url: string, params: Record<string, string>, token: string) { return createHmac('sha1', token).update(url + Object.keys(params).sort().map((k) => k + params[k]).join('')).digest('base64'); }
@Controller('v1/sms') @Public()
export class SmsController {
  constructor(private members: MembersService) {}
  @HttpCode(200) @Post('inbound') @Header('Content-Type', 'text/xml') async inbound(@Req() req: Request) {
    const body = (req.body ?? {}) as Record<string, string>;
    if (!env.TWILIO_AUTH_TOKEN || !safeEqual(String(req.headers['x-twilio-signature'] ?? ''), twilioSignature(`${env.PUBLIC_API_URL}/v1/sms/inbound`, body, env.TWILIO_AUTH_TOKEN))) throw new ForbiddenException('Invalid signature');
    const reply = await this.members.inbound(String(body.From ?? ''), String(body.Body ?? ''));
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${reply}</Message></Response>`;
  }
}
