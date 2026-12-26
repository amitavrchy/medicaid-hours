import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Activity, Prisma } from '@prisma/client';
import { env } from '../app.env';
import { AuditService } from '../platform/audit.service';
import type { Actor } from '../platform/context';
import { decryptText, encryptText, lookupHash } from '../platform/crypto';
import { toCsv } from '../platform/csv';
import { addDays, addYears, isIsoDate, todayIn } from '../platform/dates';
import { FileService } from '../platform/files';
import { NotificationService } from '../platform/notifications';
import { PrismaService } from '../platform/prisma.service';
import { ActivityFact, evaluateMember, evaluateMonth } from '../rules/compliance';
import { Lang, sms } from '../rules/messages';
import { buildPacket } from '../rules/packet';
import { stateRules } from '../rules/states';
import type { ActivityDto, ExemptionDto, ListQueryDto, MemberDto, MemberPatchDto, SubmissionDto } from './members.dto';

const include = { activities: true, exemptions: true, documents: { select: { month: true, status: true } }, submissions: { select: { status: true, submittedOn: true } } } as const;
type Full = Prisma.MemberGetPayload<{ include: typeof include }>;
const NOTICE_DAYS = [10, 3, 1], RENEWAL_DAYS = [30, 10, 3, 1];
const RISK = { overdue: 0, urgent: 1, at_risk: 2, on_track: 3, met: 4 } as const;
export const fact = (a: Activity): ActivityFact => ({ kind: a.kind as ActivityFact['kind'], date: a.date, hours: a.hours ? Number(a.hours) : null, incomeCents: a.incomeCents, creditHours: a.creditHours ? Number(a.creditHours) : null, halfTime: a.halfTime });

@Injectable()
export class MembersService {
  constructor(private db: PrismaService, private audit: AuditService, private notes: NotificationService, private files: FileService) {}

  /** The one place that decides who can see which member. */
  scope(a: Actor): Prisma.MemberWhereInput {
    if (a.role === 'MEMBER') return { userId: a.id };
    if ((a.role === 'STAFF' || a.role === 'ORG_ADMIN') && a.orgId) return { orgId: a.orgId };
    // System admins run the platform. They do not get member data.
    throw new ForbiddenException('Your role cannot open member records');
  }
  async find(a: Actor, id: string, action = 'member.viewed'): Promise<Full> {
    // "me" means the signed-in member. For staff it would match an arbitrary member.
    if (id === 'me' && a.role !== 'MEMBER') throw new NotFoundException('Member not found');
    const m = await this.db.member.findFirst({ where: { AND: [this.scope(a), id === 'me' ? {} : { id }] }, include });
    if (!m) throw new NotFoundException('Member not found');
    await this.audit.log(a, action, 'Member', m.id, undefined, undefined, m.orgId);
    return m;
  }
  evaluate(m: Full, today = todayIn(stateRules(m.stateCode).timeZone)) {
    const last = m.submissions.filter((s) => s.submittedOn).sort((x, y) => y.submittedOn!.localeCompare(x.submittedOn!))[0];
    return evaluateMember({ ...m, activities: m.activities.map(fact), exemptions: m.exemptions, acceptedMonths: m.documents.filter((d) => d.status === 'accepted' && d.month).map((d) => d.month!),
      submitted: !!last && last.status !== 'rejected' && (!m.noticeDate || last.submittedOn! >= m.noticeDate) }, stateRules(m.stateCode), today);
  }
  private card(m: Full) {
    const e = this.evaluate(m);
    return { id: m.id, displayName: m.displayName, language: m.language, assignedToId: m.assignedToId, status: e.status, reasons: e.reasons, met: e.met, deadline: e.deadline, daysLeft: e.daysLeft, noticeOpen: !!e.notice, hours: e.current.hours, hoursNeeded: e.current.hoursNeeded, incomeCents: e.current.incomeCents, pendingDocuments: m.documents.filter((d) => d.status === 'pending').length, smsActive: !!m.smsConsentAt && !m.smsOptOutAt, outcome: m.outcome };
  }
  detail(m: Full) {
    const rules = stateRules(m.stateCode);
    const phone = decryptText(m.phoneEnc);
    return { ...this.card(m), phoneLast4: phone.slice(-4), stateCode: m.stateCode, periodStart: m.periodStart, renewalDue: m.renewalDue, noticeDate: m.noticeDate, noticeReceivedOn: m.noticeReceivedOn, noticeDueOn: m.noticeDueOn, seasonalWorker: m.seasonalWorker, evaluation: this.evaluate(m), requiredHours: rules.requiredHours, requiredIncomeCents: rules.monthlyIncomeCents, submit: rules.submit,
      activities: m.activities.sort((x, y) => y.date.localeCompare(x.date)).map((x) => ({ ...fact(x), id: x.id, place: x.place, documentId: x.documentId })), exemptions: m.exemptions };
  }

  async create(a: Actor, dto: MemberDto) {
    this.checkDates(dto.periodStart, dto.renewalDue);
    const phoneHash = lookupHash(dto.phone);
    // Same answer whichever organization has the number, so nobody can probe for enrollees.
    if (await this.db.member.findUnique({ where: { phoneHash } })) throw new ConflictException('This phone number cannot be added. Contact support if it belongs to your member.');
    const m = await this.db.$transaction(async (tx) => {
      const c = await tx.member.create({ data: { orgId: a.orgId!, displayName: dto.displayName, phoneEnc: encryptText(dto.phone), phoneHash, language: dto.language ?? 'en', smsConsentAt: dto.smsConsent ? new Date() : null, periodStart: dto.periodStart, renewalDue: dto.renewalDue, seasonalWorker: dto.seasonalWorker ?? false, assignedToId: a.id }, include });
      await this.audit.log(a, 'member.created', 'Member', c.id, { smsConsent: !!dto.smsConsent }, tx);
      return c;
    });
    await this.plan(m.id);
    return this.detail(m);
  }
  private checkDates(start: string, due: string) {
    if (!isIsoDate(start) || !isIsoDate(due)) throw new BadRequestException('Enter real calendar dates');
    if (due <= start) throw new BadRequestException('The renewal date must be after the period starts');
    if (due > addYears(start, 1)) throw new BadRequestException('The period between renewals cannot be longer than a year');
  }
  async update(a: Actor, id: string, dto: MemberPatchDto) {
    const m = await this.find(a, id, 'member.opened_for_edit');
    this.checkDates(dto.periodStart ?? m.periodStart, dto.renewalDue ?? m.renewalDue);
    for (const d of [dto.noticeDate, dto.noticeReceivedOn]) if (d && (!isIsoDate(d) || d > todayIn())) throw new BadRequestException('The letter date cannot be in the future');
    const letter = dto.noticeDate === undefined ? m.noticeDate : dto.noticeDate;
    if (dto.noticeDueOn && (!isIsoDate(dto.noticeDueOn) || !letter || dto.noticeDueOn <= letter)) throw new BadRequestException('The answer-by date must be after the letter date');
    if (dto.assignedToId && !(await this.db.user.findFirst({ where: { id: dto.assignedToId, orgId: m.orgId, disabledAt: null } }))) throw new BadRequestException('Choose a team member from your organization');
    const { smsConsent, ...rest } = dto;
    // A different letter brings its own dates, so the old ones must not carry over.
    if (dto.noticeDate !== undefined && dto.noticeDate !== m.noticeDate) { rest.noticeDueOn ??= null; rest.noticeReceivedOn ??= null; }
    await this.db.$transaction(async (tx) => {
      await tx.member.update({ where: { id: m.id }, data: { ...rest, ...(smsConsent === undefined ? {} : smsConsent ? { smsConsentAt: m.smsConsentAt ?? new Date(), ...(a.role === 'MEMBER' ? { smsOptOutAt: null } : {}) } : { smsConsentAt: null }) } });
      await this.audit.log(a, 'member.updated', 'Member', m.id, { fields: Object.keys(dto) }, tx, m.orgId);
    });
    return this.after(a, m.id);
  }
  /** Reload, re-plan reminders and return the fresh record after any change. */
  private async after(_a: Actor, id: string) { await this.plan(id); return this.detail(await this.db.member.findUniqueOrThrow({ where: { id }, include })); }

  async list(a: Actor, q: ListQueryDto) {
    const rows = await this.db.member.findMany({ where: { AND: [this.scope(a), { archivedAt: null }, q.search ? { displayName: { contains: q.search, mode: 'insensitive' } } : {}, q.mine === 'true' ? { assignedToId: a.id } : {}] }, include });
    await this.audit.log(a, 'member.listed', 'Member', null, { count: rows.length });
    const cards = rows.map((m) => this.card(m)).sort((x, y) => RISK[x.status] - RISK[y.status] || x.daysLeft - y.daysLeft);
    const counts = cards.reduce<Record<string, number>>((s, c) => ({ ...s, [c.status]: (s[c.status] ?? 0) + 1 }), {});
    const hit = q.status ? cards.filter((c) => c.status === q.status) : cards, per = 50, page = q.page ?? 1;
    return { items: hit.slice((page - 1) * per, page * per), total: hit.length, counts };
  }
  async csv(a: Actor) {
    const rows = await this.db.member.findMany({ where: { AND: [this.scope(a), { archivedAt: null }] }, include });
    await this.audit.log(a, 'member.exported', 'Member', null, { count: rows.length });
    return toCsv(['name', 'status', 'deadline', 'days_left', 'hours_this_month', 'hours_needed', 'qualifying_months', 'pending_documents', 'outcome'], rows.map((m) => { const c = this.card(m), e = this.evaluate(m); return [c.displayName, c.status, c.deadline, c.daysLeft, c.hours, c.hoursNeeded, e.qualifyingMonths.join(' '), c.pendingDocuments, c.outcome]; }));
  }
  async report(a: Actor) {
    const rows = await this.db.member.findMany({ where: this.scope(a), include });
    const cards = rows.map((m) => this.card(m)), tally = (k: (c: (typeof cards)[number]) => string | null) => cards.reduce<Record<string, number>>((s, c) => { const v = k(c); return v ? { ...s, [v]: (s[v] ?? 0) + 1 } : s; }, {});
    const outcomes = tally((c) => c.outcome), known = (outcomes.kept_coverage ?? 0) + (outcomes.lost_coverage ?? 0);
    const msgs = await this.db.notification.groupBy({ by: ['status'], where: { orgId: a.orgId! }, _count: true });
    await this.audit.log(a, 'report.viewed', 'Organization', a.orgId);
    return { members: rows.length, byStatus: tally((c) => c.status), byLanguage: tally((c) => c.language), outcomes, keptCoverageRate: known ? Math.round(((outcomes.kept_coverage ?? 0) / known) * 100) : null, submitted: rows.filter((m) => m.submissions.some((s) => s.submittedOn)).length, messages: Object.fromEntries(msgs.map((x) => [x.status, x._count])) };
  }

  async addActivity(a: Actor, id: string, dto: ActivityDto) {
    const m = await this.find(a, id, 'member.opened_for_edit');
    if (!isIsoDate(dto.date)) throw new BadRequestException('Enter a real calendar date');
    if (dto.date > todayIn(stateRules(m.stateCode).timeZone)) throw new BadRequestException('You can only log days that have happened');
    if (dto.kind === 'income' ? !dto.income : dto.kind === 'education' ? !dto.halfTime && !dto.creditHours && !dto.hours : !dto.hours) throw new BadRequestException(dto.kind === 'income' ? 'Enter the income amount' : 'Enter the hours');
    if (dto.documentId && !(await this.db.document.findFirst({ where: { id: dto.documentId, memberId: m.id } }))) throw new BadRequestException('Document not found');
    // Entries over 24 hours are totals from a payslip, so they need the document they came from.
    if ((dto.hours ?? 0) > 24 && dto.kind !== 'education' && !dto.documentId) throw new BadRequestException('A single day cannot have more than 24 hours. Attach a payslip to log a longer period.');
    const data = { memberId: m.id, kind: dto.kind, date: dto.date, hours: dto.hours, incomeCents: dto.income ? Math.round(dto.income * 100) : null, creditHours: dto.creditHours, halfTime: dto.halfTime, place: dto.place, clientId: dto.clientId, documentId: dto.documentId };
    await this.db.$transaction(async (tx) => {
      // Lock the member so two quick entries cannot both slip under the 24-hour limit.
      await tx.$queryRaw`SELECT id FROM "Member" WHERE id = ${m.id}::uuid FOR UPDATE`;
      if (dto.clientId && (await tx.activity.findUnique({ where: { memberId_clientId: { memberId: m.id, clientId: dto.clientId } } }))) return;
      if (dto.hours && !dto.documentId && dto.kind !== 'education') {
        const day = await tx.activity.aggregate({ where: { memberId: m.id, date: dto.date, documentId: null, kind: { in: ['work', 'community_service', 'work_program'] } }, _sum: { hours: true } });
        if (Number(day._sum.hours ?? 0) + dto.hours > 24) throw new BadRequestException('That would be more than 24 hours on one day');
      }
      const row = await tx.activity.create({ data });
      await this.audit.log(a, 'activity.added', 'Activity', row.id, { kind: dto.kind }, tx, m.orgId);
    });
    return this.after(a, m.id);
  }
  async removeActivity(a: Actor, id: string, activityId: string) {
    const m = await this.find(a, id, 'member.opened_for_edit');
    if (!(await this.db.activity.deleteMany({ where: { id: activityId, memberId: m.id } })).count) throw new NotFoundException('Entry not found');
    await this.audit.log(a, 'activity.removed', 'Activity', activityId, undefined, undefined, m.orgId);
    return this.after(a, m.id);
  }
  async addExemption(a: Actor, id: string, dto: ExemptionDto) {
    const m = await this.find(a, id, 'member.opened_for_edit');
    if (!isIsoDate(dto.startsOn) || (dto.endsOn && (!isIsoDate(dto.endsOn) || dto.endsOn < dto.startsOn))) throw new BadRequestException('Check the dates');
    const e = await this.db.exemption.create({ data: { ...dto, memberId: m.id } });
    // The code can reveal health information, so it stays out of the log.
    await this.audit.log(a, 'exemption.claimed', 'Exemption', e.id, undefined, undefined, m.orgId);
    return this.after(a, m.id);
  }
  async setExemption(a: Actor, id: string, exemptionId: string, status: string) {
    const m = await this.find(a, id, 'member.opened_for_edit');
    if (!(await this.db.exemption.updateMany({ where: { id: exemptionId, memberId: m.id }, data: { status } })).count) throw new NotFoundException('Exemption not found');
    await this.audit.log(a, `exemption.${status}`, 'Exemption', exemptionId, undefined, undefined, m.orgId);
    return this.after(a, m.id);
  }

  async packet(a: Actor, id: string, months: string[]) {
    const m = await this.find(a, id, 'packet.created'), rules = stateRules(m.stateCode);
    const docs = await this.db.document.findMany({ where: { memberId: m.id, status: { not: 'rejected' }, kind: { not: 'state_letter' }, OR: [{ month: { in: months } }, { month: null }] }, orderBy: { createdAt: 'asc' }, take: 20 });
    const documents = [];
    for (const d of docs) { const { file, data } = await this.files.read(d.fileId); documents.push({ name: file.name, mime: file.mime, data }); }
    const facts = m.activities.map(fact);
    const pdf = await buildPacket({ language: m.language as Lang, name: m.displayName, today: todayIn(rules.timeZone), rules, documents, months: [...new Set(months)].sort().map((month) => ({ evaluation: evaluateMonth(month, facts, m.exemptions, rules, m.seasonalWorker),
      entries: m.activities.filter((x) => x.date.startsWith(month)).sort((x, y) => x.date.localeCompare(y.date)).map((x) => ({ ...fact(x), hours: x.hours ? Number(x.hours) : null, incomeCents: x.incomeCents, creditHours: x.creditHours ? Number(x.creditHours) : null, halfTime: x.halfTime, place: x.place })) })) });
    const file = await this.files.save({ orgId: m.orgId, userId: a.id }, `hours-summary-${months[0]}.pdf`, pdf);
    const s = await this.db.submission.create({ data: { memberId: m.id, fileId: file.id, months } });
    return { ...s, url: this.files.signedUrl(file.id) };
  }
  async submissions(a: Actor, id: string) {
    const m = await this.find(a, id);
    return (await this.db.submission.findMany({ where: { memberId: m.id }, orderBy: { createdAt: 'desc' } })).map((s) => ({ ...s, url: this.files.signedUrl(s.fileId) }));
  }
  async setSubmission(a: Actor, id: string, submissionId: string, dto: SubmissionDto) {
    const m = await this.find(a, id, 'member.opened_for_edit');
    const s = await this.db.submission.findFirst({ where: { id: submissionId, memberId: m.id } });
    if (!s) throw new NotFoundException('Packet not found');
    const today = todayIn(stateRules(m.stateCode).timeZone);
    if (dto.submittedOn && dto.submittedOn > today) throw new BadRequestException('The date cannot be in the future');
    if (dto.status !== 'submitted' && !s.submittedOn) throw new ConflictException('Record when it was sent first');
    await this.db.submission.update({ where: { id: s.id }, data: { status: dto.status, method: dto.method ?? s.method, confirmation: dto.confirmation ?? s.confirmation, submittedOn: dto.status === 'submitted' ? dto.submittedOn ?? today : s.submittedOn } });
    await this.audit.log(a, `submission.${dto.status}`, 'Submission', s.id, undefined, undefined, m.orgId);
    return this.after(a, m.id);
  }

  // Reminders
  /** Replaces a member's queued reminders with what their current situation calls for. Sent ones never repeat. */
  async plan(id: string, today?: string) {
    const m = await this.db.member.findUniqueOrThrow({ where: { id }, include });
    const rules = stateRules(m.stateCode), now = today ?? todayIn(rules.timeZone), e = this.evaluate(m, now), lang = m.language as Lang;
    await this.db.$transaction(async (tx) => {
      await tx.notification.deleteMany({ where: { subjectId: m.id, status: 'queued', template: { startsWith: 'reminder.' } } });
      if (!m.smsConsentAt || m.smsOptOutAt || m.archivedAt) return;
      const notice = e.notice && e.reasons.includes('state_notice_open');
      if (!notice && e.met) return;
      const deadline = notice ? e.notice!.respondBy : m.renewalDue;
      for (const d of notice ? NOTICE_DAYS : RENEWAL_DAYS) {
        const on = addDays(deadline, -d);
        if (on < now) continue;
        await this.notes.queue({ channel: 'sms', to: decryptText(m.phoneEnc), template: notice ? 'reminder.notice' : 'reminder.renewal', dedupeKey: `${m.id}:${notice ? 'n' : 'r'}:${deadline}:${d}`, orgId: m.orgId, subjectId: m.id, sendAt: at10am(on, rules.timeZone),
          body: notice ? sms.notice(lang, deadline, d) : sms.renewal(lang, deadline, d, on.slice(0, 7) === now.slice(0, 7) ? e.current.hoursNeeded : rules.requiredHours) }, tx);
      }
    });
  }
  /** Hours reset each month, so plans are refreshed daily before messages go out. */
  @Cron('0 11 * * *') async replanAll() { if (!env.JOBS_ENABLED) return; for (const { id } of await this.db.member.findMany({ where: { archivedAt: null }, select: { id: true } })) await this.plan(id); }

  async remindNow(a: Actor, ids: string[]) {
    const rows = await this.db.member.findMany({ where: { AND: [this.scope(a), { id: { in: ids } }] }, include });
    if (rows.length !== new Set(ids).size) throw new NotFoundException('One or more members were not found');
    let queued = 0; const skipped: { id: string; reason: string }[] = [];
    for (const m of rows) {
      const e = this.evaluate(m), lang = m.language as Lang;
      if (!m.smsConsentAt || m.smsOptOutAt) { skipped.push({ id: m.id, reason: 'no_consent' }); continue; }
      if (e.daysLeft < 0) { skipped.push({ id: m.id, reason: 'deadline_passed' }); continue; }
      const ok = await this.notes.queue({ channel: 'sms', to: decryptText(m.phoneEnc), template: 'manual', dedupeKey: `${m.id}:manual:${todayIn()}`, orgId: m.orgId, subjectId: m.id, body: e.notice ? sms.notice(lang, e.deadline, e.daysLeft) : sms.renewal(lang, e.deadline, e.daysLeft, e.current.hoursNeeded) });
      if (ok) queued++; else skipped.push({ id: m.id, reason: 'already_sent_today' });
    }
    await this.audit.log(a, 'reminder.bulk', 'Member', null, { queued, skipped: skipped.length });
    return { queued, skipped };
  }
  async messages(a: Actor, id: string) {
    const m = await this.find(a, id);
    return (await this.db.notification.findMany({ where: { subjectId: m.id, template: { not: 'otp' } }, orderBy: { sendAt: 'desc' }, take: 50 })).map((n) => this.notes.view(n));
  }
  /** Carrier keywords. Returns the reply text. */
  async inbound(phone: string, text: string) {
    const m = await this.db.member.findUnique({ where: { phoneHash: lookupHash(phone) } });
    const word = text.trim().toUpperCase().replace(/[^A-ZÁÉÍÓÚ]/g, ''), lang = (m?.language ?? 'en') as Lang;
    if (['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'ALTO', 'PARAR'].includes(word)) {
      if (m) { await this.db.member.update({ where: { id: m.id }, data: { smsOptOutAt: new Date() } }); await this.db.notification.deleteMany({ where: { subjectId: m.id, status: 'queued' } }); await this.audit.log(null, 'sms.opt_out', 'Member', m.id, undefined, undefined, m.orgId); }
      return sms.stopped(lang);
    }
    if (['START', 'UNSTOP', 'YES', 'INICIAR'].includes(word)) {
      if (m) { await this.db.member.update({ where: { id: m.id }, data: { smsOptOutAt: null, smsConsentAt: m.smsConsentAt ?? new Date() } }); await this.audit.log(null, 'sms.opt_in', 'Member', m.id, undefined, undefined, m.orgId); await this.plan(m.id); }
      return sms.started(lang);
    }
    return sms.help(lang);
  }
}

/** 10:00 on a local calendar day, correct on both sides of a clock change. */
export function at10am(date: string, tz: string) {
  const guess = new Date(`${date}T10:00:00Z`);
  const local = new Date(guess.toLocaleString('en-US', { timeZone: tz }) + ' UTC');
  return new Date(guess.getTime() + (guess.getTime() - local.getTime()));
}
