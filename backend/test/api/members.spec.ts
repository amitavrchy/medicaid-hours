import { PDFDocument } from 'pdf-lib';
import { MembersService } from '../../src/modules/members.service';
import { NotificationService } from '../../src/platform/notifications';
import { boot, Ctx, PASSWORD } from './app';
import { randomUUID } from 'crypto';

let c: Ctx, admin: ReturnType<Ctx['as']>, rival: typeof admin, me: typeof admin, id: string;
const PHONE = '(402) 555-0142';
const signup = async (email: string) => c.as((await c.http().post('/v1/auth/register').send({ email, password: PASSWORD, name: 'Staff', role: 'ORG_ADMIN', organizationName: email }).expect(201)).body.accessToken);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
beforeAll(async () => { jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'clearImmediate', 'performance', 'hrtime', 'queueMicrotask'], now: new Date('2026-12-26T18:00:00Z') });
  c = await boot(); admin = await signup('a@x.org'); rival = await signup('b@x.org'); });
afterAll(async () => { await c.app.close(); jest.useRealTimers(); });

it('adds a member with the phone number encrypted', async () => {
  const r = await admin.post('/v1/members').send({ displayName: 'Rosa M', phone: PHONE, language: 'es', smsConsent: true, periodStart: '2026-09-01', renewalDue: '2027-02-28' }).expect(201);
  id = r.body.id; expect(r.body).toMatchObject({ phoneLast4: '0142', status: 'on_track' });
  const row = await c.db.member.findUniqueOrThrow({ where: { id } }); expect(JSON.stringify(row)).not.toMatch(/5550142/);
  await rival.post('/v1/members').send({ displayName: 'X', phone: PHONE, periodStart: '2026-09-01', renewalDue: '2027-02-28' }).expect(409);
  await admin.post('/v1/members').send({ displayName: 'X', phone: '4025550143', periodStart: '2026-09-01', renewalDue: '2028-02-28' }).expect(400);
});
it('signs a member in by code, and does not reveal who is enrolled', async () => {
  const known = await c.http().post('/v1/otp/request').send({ phone: PHONE }).expect(200), unknown = await c.http().post('/v1/otp/request').send({ phone: '4025559999' }).expect(200);
  expect(Object.keys(known.body)).toEqual(Object.keys(unknown.body));
  await c.http().post('/v1/otp/verify').send({ phone: '4025559999', code: unknown.body.devCode }).expect(401);
  const r = await c.http().post('/v1/otp/verify').send({ phone: PHONE, code: known.body.devCode }).expect(200);
  me = c.as(r.body.accessToken); expect((await me.get('/v1/members/me').expect(200)).body.id).toBe(id);
  await c.http().post('/v1/otp/verify').send({ phone: PHONE, code: known.body.devCode }).expect(401);
});
it('stops guessing after five tries, even in parallel', async () => {
  const { devCode } = (await c.http().post('/v1/otp/request').send({ phone: PHONE })).body; const wrong = devCode === '000000' ? '111111' : '000000';
  await Promise.all(Array.from({ length: 8 }, () => c.http().post('/v1/otp/verify').send({ phone: PHONE, code: wrong }).expect(401)));
  await c.http().post('/v1/otp/verify').send({ phone: PHONE, code: devCode }).expect(401);
});
it('walls off other organizations, members from staff tools, and system admins from member data', async () => {
  await rival.get(`/v1/members/${id}`).expect(404); await rival.post(`/v1/members/${id}/activities`).send({ kind: 'work', date: '2026-12-01', hours: 5 }).expect(404);
  expect((await rival.get('/v1/members').expect(200)).body.total).toBe(0);
  await me.get('/v1/members').expect(403); await me.get('/v1/audit').expect(403); await me.get(`/v1/members/${id}/notes`).expect(403); await me.patch(`/v1/members/${id}`).send({ outcome: 'other' }).expect(403);
  await admin.get('/v1/members/me').expect(404);
  await c.http().post('/v1/auth/register').send({ email: 'root@x.org', password: PASSWORD, name: 'R', role: 'ORG_ADMIN', organizationName: 'root' }); await c.db.user.update({ where: { email: 'root@x.org' }, data: { role: 'SYSTEM_ADMIN', orgId: null } });
  const root = c.as((await c.http().post('/v1/auth/login').send({ email: 'root@x.org', password: PASSWORD })).body.accessToken); await root.get(`/v1/members/${id}`).expect(403);
});
it('logs hours once per phone entry and caps a day at 24', async () => {
  const e = { kind: 'work', date: '2026-12-10', hours: 14, place: 'Bakery', clientId: randomUUID() };
  await me.post('/v1/members/me/activities').send(e).expect(201);
  expect((await me.post('/v1/members/me/activities').send(e).expect(201)).body.hours).toBe(14);
  await me.post('/v1/members/me/activities').send({ ...e, clientId: randomUUID(), hours: 11 }).expect(400);
  const both = await Promise.all([1, 2].map(() => me.post('/v1/members/me/activities').send({ kind: 'work', date: '2026-12-11', hours: 13 }))); expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
  await me.post('/v1/members/me/activities').send({ ...e, clientId: undefined, date: '2026-12-27' }).expect(400);
  await me.post('/v1/members/me/activities').send({ kind: 'work', date: '2026-12-01', hours: 60 }).expect(400);
});
it('replans reminders when the situation changes', async () => {
  const queued = async () => (await c.db.notification.findMany({ where: { subjectId: id, status: 'queued' }, orderBy: { sendAt: 'asc' } })).map((n) => [n.template, n.sendAt.toISOString().slice(0, 10)]);
  expect(await queued()).toEqual([['reminder.renewal', '2027-01-29'], ['reminder.renewal', '2027-02-18'], ['reminder.renewal', '2027-02-25'], ['reminder.renewal', '2027-02-27']]);
  await me.patch('/v1/members/me').send({ noticeDate: '2026-12-20' }).expect(200);
  expect(await queued()).toEqual([['reminder.notice', '2027-01-13'], ['reminder.notice', '2027-01-20'], ['reminder.notice', '2027-01-22']]);
  expect((await me.get('/v1/members/me/messages').expect(200)).body[0].body).toMatch(/^Horas: debe responder/);
});
it('handles STOP and START', async () => {
  const s = c.app.get(MembersService);
  expect(await s.inbound('+14025550142', ' stop ')).toMatch(/No recibirá/); expect(await c.db.notification.count({ where: { subjectId: id, status: 'queued' } })).toBe(0);
  expect((await admin.post('/v1/members/remind').send({ memberIds: [id] }).expect(200)).body.skipped).toEqual([{ id, reason: 'no_consent' }]);
  await s.inbound('+14025550142', 'START'); expect(await c.db.notification.count({ where: { subjectId: id, status: 'queued' } })).toBe(3);
  expect((await admin.post('/v1/members/remind').send({ memberIds: [id] })).body.queued).toBe(1); expect((await admin.post('/v1/members/remind').send({ memberIds: [id] })).body.queued).toBe(0);
  await c.http().post('/v1/sms/inbound').type('form').send({ From: '+14025550142', Body: 'STOP' }).expect(403);
});
it('reviews documents, then builds and tracks a packet', async () => {
  const d = (await me.post('/v1/members/me/documents').field('kind', 'employer_letter').field('month', '2026-12').attach('file', PNG, 'letter.png').expect(201)).body;
  expect((await admin.get('/v1/review-queue').expect(200)).body).toHaveLength(1); expect((await rival.get('/v1/review-queue').expect(200)).body).toHaveLength(0);
  await admin.patch(`/v1/members/${id}/documents/${d.id}/review`).send({ status: 'rejected' }).expect(400);
  await admin.patch(`/v1/members/${id}/documents/${d.id}/review`).send({ status: 'accepted' }).expect(200);
  const p = (await me.post('/v1/members/me/submissions').send({ months: ['2026-12'] }).expect(201)).body;
  const pdf = await c.http().get(p.url.replace('http://localhost:3002', '')).buffer(true).parse((res, cb) => { const b: Buffer[] = []; res.on('data', (x) => b.push(x)); res.on('end', () => cb(null, Buffer.concat(b))); }).expect(200);
  expect((await PDFDocument.load(pdf.body)).getPageCount()).toBe(2);
  await me.patch(`/v1/members/me/submissions/${p.id}`).send({ status: 'accepted' }).expect(409);
  const after = (await me.patch(`/v1/members/me/submissions/${p.id}`).send({ status: 'submitted', method: 'online', confirmation: 'C-1' }).expect(200)).body; expect(after.reasons).not.toContain('state_notice_open');
});
it('stores files and notes encrypted, and logs access without health details', async () => {
  const f = await c.db.storedFile.findFirstOrThrow({ where: { name: 'letter.png' } }); const raw = require('fs').readFileSync(require('path').join(process.env.FILE_DIR!, f.id)); expect(raw.includes(Buffer.from('PNG'))).toBe(false);
  await admin.post(`/v1/members/${id}/notes`).send({ body: 'Called about childcare' }).expect(201); expect((await c.db.note.findFirstOrThrow()).bodyEnc).not.toMatch(/childcare/);
  await me.post('/v1/members/me/exemptions').send({ code: 'pregnancy', startsOn: '2026-12-01' }).expect(201);
  const log = (await admin.get('/v1/audit').expect(200)).body; expect(log.some((x: any) => x.action === 'member.viewed')).toBe(true); expect((await rival.get('/v1/audit')).body.some((x: any) => x.entityId === id)).toBe(false);
  const stored = (await c.db.auditLog.findMany()).map((x) => ({ ...x, id: 0 })); expect(JSON.stringify(stored)).not.toMatch(/pregnan|Rosa|childcare/);
});
it('sends what is due, holds what is not, and recovers after a crash', async () => {
  const n = c.app.get(NotificationService), add = (k: string, ms: number) => n.queue({ channel: 'sms', to: '+14025550100', body: 'x', template: 't', dedupeKey: k, sendAt: new Date(Date.now() + ms) });
  await n.dispatch(); await add('due', -1000); await add('soon', 60_000); await add('stuck', -1000); await c.db.notification.update({ where: { dedupeKey: 'stuck' }, data: { status: 'sending', attempts: 1, claimedAt: new Date(Date.now() - 11 * 60_000) } });
  expect(await add('due', 0)).toBe(false); const twice = await Promise.all([n.dispatch(), n.dispatch()]); expect(twice[0].sent + twice[1].sent).toBe(2);
  const st = async (k: string) => (await c.db.notification.findUniqueOrThrow({ where: { dedupeKey: k } })).status; expect([await st('due'), await st('soon'), await st('stuck')]).toEqual(['simulated', 'queued', 'simulated']);
});
it('exports and reports for the organization', async () => { expect((await admin.get('/v1/members.csv').expect(200)).text.split('\r\n')).toHaveLength(3); expect((await admin.get('/v1/reports/outcomes').expect(200)).body).toMatchObject({ members: 1, submitted: 1, keptCoverageRate: null }); });

it('ends an unused staff session after half a day', async () => {
  const u = await c.db.user.findFirstOrThrow({ where: { role: 'ORG_ADMIN' } });
  const t = await c.db.refreshToken.findFirstOrThrow({ where: { userId: u.id }, orderBy: { createdAt: 'desc' } });
  // Date.now() is frozen in this file, while createdAt comes from the database.
  expect((t.expiresAt.getTime() - Date.now()) / 3_600_000).toBe(12);
});
