import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, HttpException, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Cron } from '@nestjs/schedule';
import { IsBoolean, isUUID } from 'class-validator';
import type { Organization } from '@prisma/client';
import { createHmac, randomUUID } from 'crypto';
import type { Request } from 'express';
import { PLAN } from '../app.billing';
import { env } from '../app.env';
import { ORG_ADMIN_ROLES } from '../app.roles';
import { AuditService } from './audit.service';
import { Actor, CurrentUser, Public, Roles } from './context';
import { safeEqual } from './crypto';
import { logLine } from './http';
import { NotificationService } from './notifications';
import { PrismaService } from './prisma.service';

/**
 * A monthly plan per organization. Card details never reach this server: Stripe's own pages take them.
 * After any event from Stripe the current state is read back from Stripe, so late or repeated events do no harm.
 */
const DAY = 86_400_000, STRIPE_VERSION = '2024-06-20';
/** Stripe retries a failed card for some days. Nothing is limited during that time. */
const GRACE_DAYS = 14;

/** Stripe signs "timestamp.body". Old timestamps are refused so a captured call cannot be replayed. */
export function verifyStripe(raw: Buffer, header: string, secret: string, now = Date.now() / 1000) {
  const parts = header.split(',').map((p) => p.split('=') as [string, string]), t = parts.find(([k]) => k === 't')?.[1];
  if (!t || !(Math.abs(now - Number(t)) <= 300)) return false;
  const expected = createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  return parts.some(([k, v]) => k === 'v1' && safeEqual(v ?? '', expected));
}

export type PlanStatus = 'off' | 'trial' | 'active' | 'past_due' | 'ended';
export function planStatus(o: Pick<Organization, 'trialEndsAt' | 'planStatus' | 'planUntil'>, now = new Date()): PlanStatus {
  if (env.PAYMENTS === 'off') return 'off';
  if (o.planStatus && o.planUntil) {
    if (o.planUntil > now && o.planStatus !== 'past_due') return 'active';
    if (o.planStatus === 'past_due' && o.planUntil.getTime() + GRACE_DAYS * DAY > now.getTime()) return 'past_due';
  }
  return o.trialEndsAt > now ? 'trial' : 'ended';
}

@Injectable()
export class BillingService {
  constructor(private db: PrismaService, private audit: AuditService, private notes: NotificationService) {}

  async stripe(method: 'GET' | 'POST', path: string, body?: Record<string, string>, key?: string) {
    const r = await fetch(`https://api.stripe.com/v1/${path}`, { method, signal: AbortSignal.timeout(15_000), body: body && new URLSearchParams(body),
      headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_VERSION, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(key ? { 'Idempotency-Key': key } : {}) } });
    const json: any = await r.json().catch(() => ({}));
    if (!r.ok) { logLine('error', 'stripe_failed', { status: r.status, code: json?.error?.code }); throw new BadRequestException('The payment provider is not available. Try again shortly.'); }
    return json;
  }
  private org(a: Actor) {
    if (!a.orgId) throw new ForbiddenException('You are not part of an organization');
    return this.db.organization.findUniqueOrThrow({ where: { id: a.orgId } });
  }

  async view(a: Actor) {
    const o = await this.org(a), count = await PLAN.count(this.db, o.id);
    const invoices = await this.db.payment.findMany({ where: { orgId: o.id, status: 'paid' }, orderBy: { paidAt: 'desc' }, take: 24, select: { id: true, amountCents: true, quantity: true, paidAt: true } });
    return { mode: env.PAYMENTS, status: planStatus(o), trialEndsAt: o.trialEndsAt, planUntil: o.planUntil, endsAfterPeriod: o.planEnding, unit: PLAN.unit, unitCents: env.PLAN_CENTS, count, monthlyCents: env.PLAN_CENTS * count, limits: PLAN.limits, canManageCard: !!o.stripeCustomer, invoices };
  }

  async checkout(a: Actor) {
    const o = await this.org(a), count = await PLAN.count(this.db, o.id);
    if (env.PAYMENTS === 'off') throw new BadRequestException('Billing is not in use');
    if (['active', 'past_due'].includes(planStatus(o))) throw new BadRequestException('Your plan is already running');
    const back = `${env.PUBLIC_WEB_URL}/billing`;
    if (env.PAYMENTS === 'simulated') {
      const id = randomUUID();
      await this.db.payment.create({ data: { id, orgId: o.id, provider: 'simulated', providerRef: `sim_${id}`, amountCents: env.PLAN_CENTS * count, quantity: count } });
      return { url: `${env.PUBLIC_WEB_URL}/billing/test/${id}`, simulated: true };
    }
    const user = await this.db.user.findUniqueOrThrow({ where: { id: a.id }, select: { email: true } });
    // The same click twice within ten minutes opens the same page instead of a second subscription.
    const s = await this.stripe('POST', 'checkout/sessions', { mode: 'subscription', client_reference_id: o.id, success_url: `${back}?paid=1`, cancel_url: back, ...(o.stripeCustomer ? { customer: o.stripeCustomer } : user.email ? { customer_email: user.email } : {}), 'subscription_data[metadata][orgId]': o.id,
      'line_items[0][quantity]': String(count), 'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(env.PLAN_CENTS), 'line_items[0][price_data][recurring][interval]': 'month', 'line_items[0][price_data][product_data][name]': PLAN.name }, `checkout-${o.id}-${count}-${Math.floor(Date.now() / 600_000)}`);
    return { url: s.url, simulated: false };
  }

  /** Test mode only: stands in for a card payment. */
  async simulate(a: Actor, id: string) {
    if (env.PAYMENTS !== 'simulated') throw new ForbiddenException('Simulated payments are turned off');
    const p = await this.db.payment.findFirst({ where: { id, orgId: a.orgId ?? undefined } });
    if (!p || !a.orgId) throw new NotFoundException('Payment not found');
    await this.db.$transaction(async (tx) => {
      if (!(await tx.payment.updateMany({ where: { id, status: 'pending' }, data: { status: 'paid', paidAt: new Date() } })).count) return;
      const until = new Date(); until.setUTCMonth(until.getUTCMonth() + 1);
      await tx.organization.update({ where: { id: p.orgId }, data: { planStatus: 'active', planUntil: until, planEnding: false, planCount: p.quantity } });
      await this.audit.log(a, 'plan.started', 'Organization', p.orgId, { amountCents: p.amountCents }, tx);
    });
    return this.view(a);
  }

  /** Stopping keeps what was paid for until the end of the month. */
  async setEnding(a: Actor, ending: boolean) {
    const o = await this.org(a);
    if (!['active', 'past_due'].includes(planStatus(o))) throw new BadRequestException('There is no running plan');
    if (o.stripeSubscription) await this.stripe('POST', `subscriptions/${o.stripeSubscription}`, { cancel_at_period_end: String(ending) });
    await this.db.organization.update({ where: { id: o.id }, data: { planEnding: ending } });
    await this.audit.log(a, ending ? 'plan.stopping' : 'plan.kept', 'Organization', o.id);
    return this.view(a);
  }
  async portal(a: Actor) {
    const o = await this.org(a);
    if (!o.stripeCustomer) throw new BadRequestException('There is no card to manage yet');
    return { url: (await this.stripe('POST', 'billing_portal/sessions', { customer: o.stripeCustomer, return_url: `${env.PUBLIC_WEB_URL}/billing` })).url };
  }

  async event(e: { type: string; data: { object: any } }) {
    const x = e.data.object;
    if (e.type === 'checkout.session.completed' && x.mode === 'subscription' && x.customer && isUUID(x.client_reference_id)) await this.db.organization.updateMany({ where: { id: x.client_reference_id, stripeCustomer: null }, data: { stripeCustomer: x.customer } });
    else if (!/^(invoice\.|customer\.subscription\.)/.test(e.type)) return;
    const o = x.customer ? await this.db.organization.findUnique({ where: { stripeCustomer: String(x.customer) } }) : null;
    if (o) await this.refresh(o);
  }
  /** Copies the state of the plan and its paid invoices from Stripe. */
  async refresh(o: Organization) {
    const customer = encodeURIComponent(o.stripeCustomer!);
    const [subs, paid] = await Promise.all([this.stripe('GET', `subscriptions?customer=${customer}&status=all&limit=10`), this.stripe('GET', `invoices?customer=${customer}&status=paid&limit=24`)]);
    const live = (s: any) => ['active', 'trialing', 'past_due'].includes(s.status), sub = subs.data.find(live) ?? subs.data[0];
    await this.db.$transaction(async (tx) => {
      if (sub) await tx.organization.update({ where: { id: o.id }, data: { stripeSubscription: live(sub) ? sub.id : null, stripeItem: sub.items.data[0]?.id ?? null, planCount: sub.items.data[0]?.quantity ?? 1, planEnding: !!sub.cancel_at_period_end,
        planStatus: live(sub) ? (sub.status === 'past_due' ? 'past_due' : 'active') : 'ended',
        // An unpaid period does not count, so the grace days start when it began.
        planUntil: new Date((live(sub) && sub.status !== 'past_due' ? sub.current_period_end : live(sub) ? sub.current_period_start : sub.ended_at ?? sub.current_period_start) * 1000) } });
      for (const i of paid.data) if (i.amount_paid > 0) await tx.payment.upsert({ where: { providerRef: i.id }, update: {}, create: { orgId: o.id, provider: 'stripe', providerRef: i.id, amountCents: i.amount_paid, quantity: i.lines?.data?.[0]?.quantity ?? 1, status: 'paid', paidAt: new Date((i.status_transitions?.paid_at ?? i.created) * 1000) } });
    });
  }

  /** Once a day: warn before a trial ends, and charge for the right number of people from the next bill on. */
  @Cron('0 15 * * *') async daily() { if (env.JOBS_ENABLED && env.PAYMENTS !== 'off') await this.runDaily(); }
  async runDaily(now = new Date()) {
    let warned = 0, changed = 0;
    for (const o of await this.db.organization.findMany({ where: { trialEndsAt: { gt: now, lt: new Date(now.getTime() + 7 * DAY) }, planStatus: null } })) {
      const admins = await this.db.user.findMany({ where: { orgId: o.id, role: { in: ORG_ADMIN_ROLES }, disabledAt: null, email: { not: null } }, select: { id: true, email: true } });
      const last = o.trialEndsAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });
      for (const u of admins) if (await this.notes.queue({ channel: 'email', to: u.email!, subject: 'Your free trial is ending', template: 'trial_ending', orgId: o.id, dedupeKey: `trial:${o.id}:${u.id}`,
        body: `Your free trial ends on ${last}. To keep going, choose the plan here:\n${env.PUBLIC_WEB_URL}/billing\n\nYour records stay open and you can export them whether or not you choose a plan.` })) warned++;
    }
    if (env.PAYMENTS === 'stripe') for (const o of await this.db.organization.findMany({ where: { planStatus: 'active', stripeItem: { not: null }, stripeSubscription: { not: null } } })) {
      const count = await PLAN.count(this.db, o.id);
      if (count === o.planCount) continue;
      try { await this.stripe('POST', `subscription_items/${o.stripeItem}`, { quantity: String(count) }); await this.db.organization.update({ where: { id: o.id }, data: { planCount: count } }); changed++; }
      catch { logLine('error', 'plan_count_failed', { orgId: o.id }); }
    }
    return { warned, changed };
  }
}

/** Stops only what PLAN.limited lists. Records, sync and exports always work. */
@Injectable()
export class PlanGuard implements CanActivate {
  constructor(private db: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest(), a: Actor | undefined = req.user;
    if (env.PAYMENTS === 'off' || !a?.orgId || !PLAN.limited.includes(`${req.method} ${req.route?.path}`)) return true;
    const o = await this.db.organization.findUniqueOrThrow({ where: { id: a.orgId } });
    if (planStatus(o) === 'ended') throw new HttpException({ code: 'plan_needed', message: `Your free trial or plan has ended. ${PLAN.limits} An admin can choose a plan under Billing.` }, 402);
    return true;
  }
}

class EndingDto { @IsBoolean() ending: boolean; }

@Controller('v1/billing')
@Roles(...ORG_ADMIN_ROLES)
export class BillingController {
  constructor(private billing: BillingService) {}
  @Get() view(@CurrentUser() a: Actor) { return this.billing.view(a); }
  @Post('checkout') checkout(@CurrentUser() a: Actor) { return this.billing.checkout(a); }
  @HttpCode(200) @Post('test/:id') simulate(@CurrentUser() a: Actor, @Param('id', ParseUUIDPipe) id: string) { return this.billing.simulate(a, id); }
  @Patch() ending(@CurrentUser() a: Actor, @Body() d: EndingDto) { return this.billing.setEnding(a, d.ending); }
  @HttpCode(200) @Post('portal') portal(@CurrentUser() a: Actor) { return this.billing.portal(a); }
  @Public() @HttpCode(200) @Post('webhook') async webhook(@Req() req: RawBodyRequest<Request>) {
    if (!env.STRIPE_WEBHOOK_SECRET || !req.rawBody || !verifyStripe(req.rawBody, String(req.headers['stripe-signature'] ?? ''), env.STRIPE_WEBHOOK_SECRET)) throw new BadRequestException('Invalid signature');
    await this.billing.event(JSON.parse(req.rawBody.toString('utf8')));
    return { received: true };
  }
}

@Module({ controllers: [BillingController], providers: [BillingService, { provide: APP_GUARD, useClass: PlanGuard }], exports: [BillingService] })
export class BillingModule {}
