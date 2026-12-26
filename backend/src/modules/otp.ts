import { Body, Controller, HttpCode, Injectable, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { env } from '../app.env';
import { AuditService } from '../platform/audit.service';
import { sendSession } from '../platform/auth.controller';
import { AuthService } from '../platform/auth.service';
import { Public } from '../platform/context';
import { lookupHash, safeEqual } from '../platform/crypto';
import { NotificationService } from '../platform/notifications';
import { PrismaService } from '../platform/prisma.service';
import { Lang, sms } from '../rules/messages';
import { OtpRequestDto, OtpVerifyDto } from './members.dto';

const MAX_ATTEMPTS = 5;
@Injectable()
export class OtpService {
  constructor(private db: PrismaService, private notes: NotificationService, private auth: AuthService, private audit: AuditService) {}
  async request(phone: string) {
    const phoneHash = lookupHash(phone);
    const recent = await this.db.otpChallenge.count({ where: { phoneHash, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    if (recent < 3) {
      const row = await this.db.otpChallenge.create({ data: { phoneHash, codeHash: lookupHash(`${phoneHash}:${code}`), expiresAt: new Date(Date.now() + 10 * 60_000) } });
      const m = await this.db.member.findUnique({ where: { phoneHash } });
      if (m && !m.archivedAt) { await this.notes.queue({ channel: 'sms', to: phone, template: 'otp', body: sms.otp(m.language as Lang, code), dedupeKey: `otp:${row.id}`, subjectId: m.id }); await this.notes.dispatch(5); }
    }
    // The answer never says whether the number is enrolled.
    return { sent: true, ...(env.NODE_ENV !== 'production' && !env.TWILIO_ACCOUNT_SID && recent < 3 ? { devCode: code } : {}) };
  }
  async verify(phone: string, code: string) {
    const phoneHash = lookupHash(phone), fail = () => new UnauthorizedException('That code is not correct or has expired');
    const row = await this.db.otpChallenge.findFirst({ where: { phoneHash, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
    if (!row) throw fail();
    // Count the attempt first and atomically, so parallel guesses cannot exceed the limit.
    const counted = await this.db.otpChallenge.updateMany({ where: { id: row.id, usedAt: null, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
    if (!counted.count || !safeEqual(row.codeHash, lookupHash(`${phoneHash}:${code}`))) throw fail();
    const member = await this.db.member.findUnique({ where: { phoneHash } });
    if (!member || member.archivedAt) throw fail();
    const userId = await this.db.$transaction(async (tx) => {
      if (!(await tx.otpChallenge.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })).count) throw fail();
      let id = member.userId;
      if (!id) { id = (await tx.user.create({ data: { name: member.displayName, role: 'MEMBER', orgId: null } })).id; await tx.member.update({ where: { id: member.id }, data: { userId: id } }); }
      await this.audit.log({ id, role: 'MEMBER', orgId: null }, 'user.login', 'User', id, undefined, tx, member.orgId);
      return id;
    });
    return this.auth.startSession(userId);
  }
}
@Controller('v1/otp') @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } })
export class OtpController {
  constructor(private otp: OtpService) {}
  @HttpCode(200) @Post('request') request(@Body() dto: OtpRequestDto) { return this.otp.request(dto.phone); }
  @HttpCode(200) @Post('verify') async verify(@Body() dto: OtpVerifyDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return sendSession(req, res, await this.otp.verify(dto.phone, dto.code)); }
}
