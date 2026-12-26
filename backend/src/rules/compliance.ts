import { addDays, daysBetween } from '../platform/dates';
import type { StateRules } from './states';

export type ActivityKind = 'work' | 'community_service' | 'work_program' | 'education' | 'income';
export interface ActivityFact { kind: ActivityKind; date: string; hours?: number | null; incomeCents?: number | null; creditHours?: number | null; halfTime?: boolean | null }
export interface ExemptionFact { code: string; startsOn: string; endsOn?: string | null; status: string }
export type Route = 'exempt' | 'half_time_school' | 'hours' | 'income' | 'seasonal_income';

const round2 = (n: number) => Math.round(n * 100) / 100;
export const monthOf = (d: string) => d.slice(0, 7);
export function addMonths(month: string, n: number) { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); }
export function lastDay(month: string) { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
/** 42 CFR 435.552(d): one credit hour is 3 hours a week, and a month is 4.33 weeks. */
export const creditToMonthlyHours = (credits: number) => round2(credits * 3 * 4.33);

/** 42 CFR 435.552(a). Any one route is enough for the month. */
export function evaluateMonth(month: string, all: ActivityFact[], exemptions: ExemptionFact[], rules: StateRules, seasonalWorker = false) {
  const facts = all.filter((a) => monthOf(a.date) === month);
  const hoursBy = { work: 0, community_service: 0, work_program: 0, education: 0 };
  let incomeCents = 0, halfTime = false;
  for (const f of facts) {
    if (f.kind === 'income') { incomeCents += f.incomeCents ?? 0; continue; }
    if (f.kind === 'education') { if (f.halfTime) halfTime = true; else hoursBy.education += f.creditHours ? creditToMonthlyHours(f.creditHours) : f.hours ?? 0; continue; }
    hoursBy[f.kind] += f.hours ?? 0;
    incomeCents += f.incomeCents ?? 0;
  }
  // Half-time school qualifies alone, and its hours may not be added to other activities.
  const hours = round2(hoursBy.work + hoursBy.community_service + hoursBy.work_program + (halfTime ? 0 : hoursBy.education));
  const exemption = exemptions.find((e) => e.status !== 'rejected' && e.startsOn <= lastDay(month) && (!e.endsOn || e.endsOn >= `${month}-01`));
  const sixMonthAverageCents = seasonalWorker
    ? Math.floor(Array.from({ length: 6 }, (_, i) => addMonths(month, -1 - i)).reduce((s, m) => s + all.filter((a) => monthOf(a.date) === m && a.kind !== 'education').reduce((t, a) => t + (a.incomeCents ?? 0), 0), 0) / 6) : 0;

  const route: Route | null = exemption ? 'exempt' : halfTime ? 'half_time_school' : hours >= rules.requiredHours ? 'hours'
    : incomeCents >= rules.monthlyIncomeCents ? 'income' : seasonalWorker && sixMonthAverageCents >= rules.monthlyIncomeCents ? 'seasonal_income' : null;
  return { month, met: route !== null, route, exemption: exemption?.code ?? null, hours, hoursBy, incomeCents, halfTimeSchool: halfTime, sixMonthAverageCents,
    hoursNeeded: route ? 0 : round2(rules.requiredHours - hours), incomeNeededCents: route ? 0 : rules.monthlyIncomeCents - incomeCents };
}

/**
 * The 30 days begin on the day of receipt, so the last day is receipt + 29.
 * Coverage may end no later than the end of the month after the month the period ends.
 */
export function noticeDeadline(rules: StateRules, noticeDate?: string | null, receivedOn?: string | null, printedDue?: string | null) {
  if (!noticeDate && !receivedOn) return null;
  const presumed = noticeDate ? addDays(noticeDate, rules.presumedReceiptDays) : null;
  const received = receivedOn ?? presumed!;
  const computed = addDays(received, rules.responseDays - 1);
  // Never show a later day than the one the state printed.
  const respondBy = printedDue && printedDue < computed ? printedDue : computed;
  return { received, printed: respondBy !== computed, presumed: !receivedOn, respondBy, coverageCouldEndBy: lastDay(addMonths(monthOf(respondBy), 1)) };
}

export type Status = 'met' | 'on_track' | 'at_risk' | 'urgent' | 'overdue';
export interface MemberFacts { periodStart: string; renewalDue: string; noticeDate?: string | null; noticeReceivedOn?: string | null; noticeDueOn?: string | null; seasonalWorker: boolean; activities: ActivityFact[]; exemptions: ExemptionFact[]; acceptedMonths?: string[]; submitted?: boolean }

export function evaluateMember(m: MemberFacts, rules: StateRules, today: string) {
  const first = monthOf(m.periodStart), end = monthOf(m.renewalDue), current = monthOf(today);
  const months = [];
  for (let x = first; x <= end && x <= current && months.length < 24; x = addMonths(x, 1)) months.push(evaluateMonth(x, m.activities, m.exemptions, rules, m.seasonalWorker));
  const qualifying = months.filter((x) => x.met);
  const met = qualifying.length >= rules.requiredMonths;
  const notice = noticeDeadline(rules, m.noticeDate, m.noticeReceivedOn, m.noticeDueOn);
  const deadline = notice ? notice.respondBy : m.renewalDue;
  const daysLeft = daysBetween(today, deadline);
  const now = months.find((x) => x.month === current) ?? evaluateMonth(current, m.activities, m.exemptions, rules, m.seasonalWorker);

  // Full months still ahead, plus this one, are the remaining chances to qualify.
  const daysInMonthLeft = daysBetween(today, lastDay(current)) + 1;
  const usableDays = Math.max(0, Math.min(daysInMonthLeft, daysBetween(today, m.renewalDue) + 1));
  const hoursPerDay = !now.met && usableDays > 0 ? round2(now.hoursNeeded / usableDays) : 0;
  const monthsAhead = Math.max(0, monthsBetween(current, end));
  const currentAchievable = now.met || (usableDays > 0 && hoursPerDay <= 8);
  const shortBy = rules.requiredMonths - qualifying.length;

  const reasons: string[] = [];
  let status: Status;
  if (notice && !m.submitted) { status = daysLeft < 0 ? 'overdue' : daysLeft <= 10 || !met ? 'urgent' : 'at_risk'; reasons.push('state_notice_open'); if (!met) reasons.push('no_qualifying_month'); }
  else if (met) { status = 'met'; if (qualifying.every((q) => q.route === 'exempt') ) reasons.push('relies_on_exemption'); if (!m.acceptedMonths?.some((x) => qualifying.some((q) => q.month === x)) && qualifying.some((q) => q.route !== 'exempt')) reasons.push('proof_missing'); }
  else if (daysLeft < 0) { status = 'overdue'; reasons.push('no_qualifying_month'); }
  else if (monthsAhead + (currentAchievable ? 1 : 0) <= shortBy) { status = daysLeft <= 30 || !currentAchievable ? 'urgent' : 'at_risk'; reasons.push('last_chance_month'); }
  else { status = daysLeft <= 60 ? 'at_risk' : 'on_track'; if (daysLeft <= 60) reasons.push('renewal_soon'); }
  return { status, reasons, met, qualifyingMonths: qualifying.map((q) => q.month), requiredMonths: rules.requiredMonths, months, current: now, notice, deadline, daysLeft,
    plan: { hoursNeeded: now.hoursNeeded, incomeNeededCents: now.incomeNeededCents, daysLeftInMonth: usableDays, hoursPerDay, achievable: currentAchievable } };
}
function monthsBetween(a: string, b: string) { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); }
