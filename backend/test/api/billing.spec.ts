import { createHmac } from 'crypto';
import { env } from '../../src/app.env';
import { BillingService } from '../../src/platform/billing';
import { boot, Ctx, PASSWORD } from './app';

let c: Ctx, admin: ReturnType<Ctx['as']>, orgId: string, bill: BillingService;
const set = (o: Partial<typeof env>) => Object.assign(env, o);
beforeAll(async () => {
  c = await boot(); bill = c.app.get(BillingService);
  const r = (await c.http().post('/v1/auth/register').send({ email: 'boss@x.com', password: PASSWORD, name: 'Boss', role: 'ORG_ADMIN', organizationName: 'Org' }).expect(201)).body;
  admin = c.as(r.accessToken); orgId = r.user.orgId;
});
afterEach(() => { set({ PAYMENTS: 'simulated', STRIPE_SECRET_KEY: undefined, STRIPE_WEBHOOK_SECRET: undefined }); jest.restoreAllMocks(); });
afterAll(() => c.app.close());
const org = (data: object) => c.db.organization.update({ where: { id: orgId }, data });
const DAY = 86_400_000, ago = (d: number) => new Date(Date.now() - d * DAY), ahead = (d: number) => ago(-d);
const addPerson = (n: number) => admin.post('/v1/team').send({ email: `p${n}@x.com`, name: `P ${n}`, role: 'STAFF' });

it('starts with a free month', async () => {
  const b = (await admin.get('/v1/billing').expect(200)).body;
  expect(b).toMatchObject({ status: 'trial', count: 1, invoices: [], canManageCard: false });
  expect(Math.round((new Date(b.trialEndsAt).getTime() - Date.now()) / DAY)).toBe(30);
  await addPerson(1).expect(201);
});
it('limits only new people and imports once the trial is over', async () => {
  await org({ trialEndsAt: ago(1) });
  const r = await addPerson(2).expect(402); expect(r.body.error).toMatchObject({ code: 'plan_needed' });
  for (const p of ['/v1/members', '/v1/members.csv', '/v1/review-queue']) await admin.get(p).expect(200);
});
it('a test payment starts the plan once, and stopping keeps the paid month', async () => {
  const { url } = (await admin.post('/v1/billing/checkout').expect(201)).body, id = url.split('/').pop();
  const b = (await admin.post(`/v1/billing/test/${id}`).expect(200)).body;
  expect(b).toMatchObject({ status: 'active', invoices: [{ amountCents: b.monthlyCents }] });
  expect((await admin.post(`/v1/billing/test/${id}`).expect(200)).body).toMatchObject({ planUntil: b.planUntil, invoices: [{}] });
  await admin.post('/v1/billing/checkout').expect(400);
  await addPerson(3).expect(201);
  expect((await admin.patch('/v1/billing').send({ ending: true }).expect(200)).body).toMatchObject({ status: 'active', endsAfterPeriod: true });
  expect((await admin.patch('/v1/billing').send({ ending: false }).expect(200)).body.endsAfterPeriod).toBe(false);
});
it('is for admins, and one organization cannot finish the payment of another', async () => {
  const r = (await c.http().post('/v1/auth/register').send({ email: 'other@x.com', password: PASSWORD, name: 'O', role: 'ORG_ADMIN', organizationName: 'Other' })).body, other = c.as(r.accessToken);
  const id = (await other.post('/v1/billing/checkout').expect(201)).body.url.split('/').pop();
  await admin.post(`/v1/billing/test/${id}`).expect(404);
  await c.http().get('/v1/billing').expect(401);
  const t = (await admin.post('/v1/team').send({ email: 'mate@x.com', name: 'Mate', role: 'STAFF' }).expect(201)).body;
  const mate = c.as((await c.http().post('/v1/auth/login').send({ email: 'mate@x.com', password: t.temporaryPassword }).expect(200)).body.accessToken);
  await mate.get('/v1/billing').expect(403);
});
it('warns admins once, a week before the trial ends', async () => {
  await org({ planStatus: null, planUntil: null, trialEndsAt: ahead(5) });
  expect((await bill.runDaily()).warned).toBe(1); expect((await bill.runDaily()).warned).toBe(0);
});

describe('with Stripe', () => {
  const secret = 'whsec_test', now = () => Math.floor(Date.now() / 1000);
  let sub: any, asked: { url: string; body: string }[];
  const send = (e: object, key = secret, t = now()) => { const raw = JSON.stringify(e); return c.http().post('/v1/billing/webhook').set('Content-Type', 'application/json').set('Stripe-Signature', `t=${t},v1=${createHmac('sha256', key).update(`${t}.${raw}`).digest('hex')}`).send(raw); };
  beforeEach(() => {
    set({ PAYMENTS: 'stripe', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: secret }); asked = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (u: any, i: any) => { const url = String(u).replace('https://api.stripe.com/v1/', ''); asked.push({ url, body: String(i?.body ?? '') });
      return new Response(JSON.stringify(url.startsWith('subscriptions?') ? { data: [sub] } : url.startsWith('invoices?') ? { data: [{ id: 'in_1', amount_paid: 5000, created: now(), lines: { data: [{ quantity: 2 }] } }] } : { url: 'https://checkout.stripe.test/x' })); });
  });
  it('opens Stripe\'s page for the right amount', async () => {
    await org({ planStatus: null, planUntil: null });
    expect((await admin.post('/v1/billing/checkout').expect(201)).body.url).toBe('https://checkout.stripe.test/x');
    const p = new URLSearchParams(asked[0].body); expect(p.get('mode')).toBe('subscription'); expect(p.get('client_reference_id')).toBe(orgId); expect(p.get('line_items[0][price_data][unit_amount]')).toBe(String(env.PLAN_CENTS));
  });
  it('follows the plan through payment, a failed card and the end, whatever the order of events', async () => {
    const live = { id: 'sub_1', status: 'active', cancel_at_period_end: false, current_period_start: now(), current_period_end: now() + 30 * 86400, items: { data: [{ id: 'si_1', quantity: 2 }] } }; sub = live;
    await send({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', customer: 'cus_1', client_reference_id: orgId } } }).expect(200);
    await send({ type: 'invoice.paid', data: { object: { customer: 'cus_1' } } }).expect(200);
    const b = (await admin.get('/v1/billing')).body; expect(b).toMatchObject({ status: 'active', canManageCard: true }); expect(b.invoices.filter((i: any) => i.amountCents === 5000)).toHaveLength(1);
    sub = { ...live, status: 'past_due' }; await send({ type: 'invoice.payment_failed', data: { object: { customer: 'cus_1' } } }).expect(200);
    expect((await admin.get('/v1/billing')).body.status).toBe('past_due');
    // A stale "active" event arrives after the plan ended. Stripe is asked, so the plan stays ended.
    await org({ trialEndsAt: ago(1) }); sub = { ...live, status: 'canceled', ended_at: now() - 5 };
    await send({ type: 'customer.subscription.updated', data: { object: { customer: 'cus_1', status: 'active' } } }).expect(200);
    expect((await admin.get('/v1/billing')).body.status).toBe('ended');
  });
  it('charges for the right number of people from the next bill', async () => {
    await org({ planStatus: 'active', planUntil: ahead(9), stripeItem: 'si_1', stripeSubscription: 'sub_1', planCount: 7 });
    expect((await bill.runDaily()).changed).toBe(1); expect(asked.at(-1)!.url).toBe('subscription_items/si_1'); expect((await bill.runDaily()).changed).toBe(0);
  });
  it('refuses forged and old events, and ignores unknown customers', async () => {
    const e = { type: 'invoice.paid', data: { object: { customer: 'cus_1' } } };
    await send(e, 'wrong').expect(400); await send(e, secret, now() - 4000).expect(400); await c.http().post('/v1/billing/webhook').send(e).expect(400);
    await send({ type: 'invoice.paid', data: { object: { customer: 'cus_nobody' } } }).expect(200);
    await send({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', customer: 'cus_9', client_reference_id: null } } }).expect(200); expect(asked).toHaveLength(0);
  });
});
