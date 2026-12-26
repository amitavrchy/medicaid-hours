import { existsSync } from 'fs';
if (existsSync('.env')) process.loadEnvFile('.env');
/** Invented people for local development. In production it needs DEMO=true. */
async function main() {
  const { env } = await import('../src/app.env'); if (env.NODE_ENV === 'production' && !env.DEMO) throw new Error('Demo data needs development or DEMO=true');
  const { PrismaClient } = await import('@prisma/client'); const { hashPassword, encryptText, lookupHash } = await import('../src/platform/crypto'); const { addDays, todayIn } = await import('../src/platform/dates'); const { addMonths } = await import('../src/rules/compliance');
  const db = new PrismaClient();
  // Members normally get their account at the first text-message sign-in. The demo member needs one before that.
  const openMember = async () => {
    const m = await db.member.findUnique({ where: { phoneHash: lookupHash('+14025550100') } }); if (!m || await db.user.findUnique({ where: { email: 'member@demo.test' } })) return;
    if (m.userId) await db.user.update({ where: { id: m.userId }, data: { email: 'member@demo.test' } });
    else await db.member.update({ where: { id: m.id }, data: { user: { create: { email: 'member@demo.test', name: m.displayName, role: 'MEMBER' } } } });
  };
  const today = todayIn(), m = today.slice(0, 7);
  const people: [string, string, number, { notice?: number; acts?: any[]; ex?: string }][] = [
    ['Rosa M.', 'es', 70, { acts: [{ kind: 'work', date: `${m}-02`, hours: 8, place: 'Panadería Sol' }, { kind: 'work', date: `${m}-05`, hours: 7.5, place: 'Panadería Sol' }, { kind: 'community_service', date: `${m}-08`, hours: 4, place: 'Food bank' }] }],
    ['Marcus T.', 'en', 20, { notice: -14 }], ['Linh P.', 'en', 45, { acts: [{ kind: 'income', date: `${addMonths(m, -1)}-15`, incomeCents: 91000, place: 'Cafe' }] }],
    ['Jordan K.', 'en', 25, { acts: [{ kind: 'work', date: `${m}-03`, hours: 20, documentId: null, place: 'Warehouse' }] }], ['Elena V.', 'es', 110, { ex: 'caregiver' }], ['Dev S.', 'en', 140, { acts: [{ kind: 'education', date: `${m}-01`, creditHours: 6, place: 'Metro Community College' }] }], ['Tasha W.', 'en', -3, {}]];
  const phoneOf = (i: number) => `+1402555010${i}`;
  const dates = (due: number, o: { notice?: number }) => ({ periodStart: addDays(today, due - 180), renewalDue: addDays(today, due), noticeDate: o.notice ? addDays(today, o.notice) : null });
  const hours = (o: { acts?: any[] }) => ({ create: (o.acts ?? []).filter((a) => a.date <= today) });
  if (await db.user.findUnique({ where: { email: 'admin@demo.test' } })) {
    await openMember();
    // Deadlines pass in real time. On a later day the made-up members get their dates and hours again, counted from today.
    const first = await db.member.findUnique({ where: { phoneHash: lookupHash(phoneOf(0)) } }), old = !!first && first.renewalDue !== addDays(today, people[0][2]);
    if (old) for (const [i, [, , due, o]] of people.entries()) {
      const p = await db.member.findUnique({ where: { phoneHash: lookupHash(phoneOf(i)) } }); if (!p) continue;
      await db.activity.deleteMany({ where: { memberId: p.id, documentId: null } });
      await db.member.update({ where: { id: p.id }, data: { ...dates(due, o), activities: hours(o) } });
    }
    console.log(old ? 'Demo data already exists. Its dates now count from today' : 'Demo data already exists'); return db.$disconnect();
  }
  const passwordHash = await hashPassword('demo-password-1');
  const org = await db.organization.create({ data: { name: 'Prairie Health Partners (demo)' } });
  const admin = await db.user.create({ data: { email: 'admin@demo.test', name: 'Avery Demo', role: 'ORG_ADMIN', orgId: org.id, passwordHash } });
  await db.user.create({ data: { email: 'staff@demo.test', name: 'Sam Demo', role: 'STAFF', orgId: org.id, passwordHash } });
  for (const [i, [displayName, language, due, o]] of people.entries()) {
    const phone = phoneOf(i);
    await db.member.create({ data: { orgId: org.id, displayName, language, phoneEnc: encryptText(phone), phoneHash: lookupHash(phone), smsConsentAt: i === 3 ? null : new Date(), ...dates(due, o), assignedToId: admin.id,
      activities: hours(o), exemptions: o.ex ? { create: { code: o.ex, startsOn: addDays(today, -60) } } : undefined } });
  }
  await openMember();
  console.log('Demo accounts: admin@demo.test, staff@demo.test. Password: demo-password-1. Member phone: 402-555-0100'); await db.$disconnect();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
