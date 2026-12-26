import { at10am } from '../../src/modules/members.service';
import { decryptText, encryptText } from '../../src/platform/crypto';
import { creditToMonthlyHours, evaluateMember, evaluateMonth, noticeDeadline } from '../../src/rules/compliance';
import { explainLetter, findDates } from '../../src/rules/letters';
import { sms } from '../../src/rules/messages';
import { readPayslip } from '../../src/rules/payslip';
import { stateRules } from '../../src/rules/states';

const NE = stateRules('NE');
const work = (date: string, hours: number) => ({ kind: 'work' as const, date, hours });
const month = (facts: any[], ex: any[] = [], seasonal = false) => evaluateMonth('2026-12', facts, ex, NE, seasonal);

describe('a month', () => {
  it('needs exactly 80 hours', () => { expect(month([work('2026-12-01', 79.99)]).met).toBe(false); expect(month([work('2026-12-01', 40), { kind: 'community_service', date: '2026-12-02', hours: 40 }])).toMatchObject({ met: true, route: 'hours', hours: 80 }); });
  it('ignores other months', () => { expect(month([work('2026-11-30', 80), work('2027-01-01', 80)]).hours).toBe(0); });
  it('accepts $580 of income, not a cent less', () => { const i = (c: number) => month([{ kind: 'income', date: '2026-12-05', incomeCents: c }]); expect(i(57999)).toMatchObject({ met: false, incomeNeededCents: 1 }); expect(i(58000).route).toBe('income'); });
  it('accepts half-time school alone, and never adds its hours to work', () => { expect(month([{ kind: 'education', date: '2026-12-01', halfTime: true }]).route).toBe('half_time_school'); });
  it('converts part-time credits: 3 hours a week each, 4.33 weeks', () => {
    expect(creditToMonthlyHours(3)).toBe(38.97);
    expect(month([{ kind: 'education', date: '2026-12-01', creditHours: 3 }, work('2026-12-02', 41.03)])).toMatchObject({ met: true, hours: 80 });
  });
  it('averages six prior months for seasonal workers only', () => {
    const facts = [{ kind: 'income' as const, date: '2026-07-10', incomeCents: 348000 }];
    expect(month(facts, [], true)).toMatchObject({ route: 'seasonal_income', sixMonthAverageCents: 58000 }); expect(month(facts).met).toBe(false);
  });
  it('counts an exemption that covers any day, unless rejected', () => {
    const e = (o: object) => month([], [{ code: 'caregiver', startsOn: '2026-12-31', status: 'claimed', ...o }]).route;
    expect(e({})).toBe('exempt'); expect(e({ status: 'rejected' })).toBeNull(); expect(e({ startsOn: '2026-01-01', endsOn: '2026-11-30' })).toBeNull();
  });
});
describe('a state notice', () => {
  it('counts as received 5 days after its date, and day 1 is the day of receipt', () => {
    expect(noticeDeadline(NE, '2026-12-01')).toEqual({ received: '2026-12-06', printed: false, presumed: true, respondBy: '2027-01-04', coverageCouldEndBy: '2027-02-28' });
    expect(noticeDeadline(NE, '2026-12-01', '2026-12-10')).toMatchObject({ respondBy: '2027-01-08', presumed: false });
  });
});
describe('a member', () => {
  const m = { periodStart: '2026-07-01', renewalDue: '2026-12-31', seasonalWorker: false, activities: [] as any[], exemptions: [] };
  const at = (o: object, today: string) => evaluateMember({ ...m, ...o }, NE, today);
  it('is done after one qualifying month in the period, not every month', () => { expect(at({ activities: [work('2026-08-05', 80)] }, '2026-12-26')).toMatchObject({ status: 'met', met: true, qualifyingMonths: ['2026-08'] }); });
  it('does not count a month before the period', () => { expect(at({ activities: [work('2026-06-05', 80)] }, '2026-12-26').met).toBe(false); });
  it('moves from on track to urgent as chances run out', () => { expect(at({}, '2026-08-01').status).toBe('on_track'); expect(at({}, '2026-11-15').status).toBe('at_risk'); expect(at({}, '2026-12-26')).toMatchObject({ status: 'urgent' }); expect(at({}, '2027-01-01').status).toBe('overdue'); });
  it('plans hours per day and says when it is out of reach', () => { expect(at({ activities: [work('2026-12-02', 50)] }, '2026-12-22').plan).toMatchObject({ hoursNeeded: 30, daysLeftInMonth: 10, hoursPerDay: 3, achievable: true }); expect(at({}, '2026-12-26').plan.achievable).toBe(false); });
  it('stays urgent with an open notice until proof is sent', () => { const o = { activities: [work('2026-08-05', 80)], noticeDate: '2026-12-01' }; expect(at(o, '2026-12-26')).toMatchObject({ status: 'urgent', deadline: '2027-01-04' }); expect(at({ ...o, submitted: true }, '2026-12-26').status).toBe('met'); });
});
describe('letters and payslips', () => {
  it('uses the printed answer-by date when it is earlier than the computed one', () => {
    expect(noticeDeadline(NE, '2026-12-20')?.respondBy).toBe('2027-01-23');
    expect(noticeDeadline(NE, '2026-12-20', null, '2027-01-18')).toMatchObject({ respondBy: '2027-01-18', printed: true });
    expect(noticeDeadline(NE, '2026-12-20', null, '2027-02-20')).toMatchObject({ respondBy: '2027-01-23', printed: false });
  });
  it('explains the state notice and finds the real deadline', () => {
    const r = explainLetter('Notice Date: December 1, 2026\nMedicaid Work Requirements Verification of Compliance Notice - Action Needed', NE);
    expect(r).toMatchObject({ kind: 'compliance_notice', noticeDate: '2026-12-01' }); expect(r.deadline?.respondBy).toBe('2027-01-04');
  });
  it('understands a notice in ordinary words and reads the date the state printed', () => {
    const r = explainLetter('Notice date: December 1, 2026. We could not verify that you met the 80 hours work requirement. You must send proof by January 5, 2027 or your Medicaid will close.', NE);
    expect(r).toMatchObject({ kind: 'compliance_notice', noticeDate: '2026-12-01', printedDeadline: '2027-01-05' });
    expect(explainLetter('No pudimos verificar que cumplió con los requisitos de trabajo. Responda antes del 5 de enero de 2027.', NE)).toMatchObject({ kind: 'compliance_notice', noticeDate: null, deadline: null, printedDeadline: '2027-01-05' });
    expect(explainLetter('Your coverage will end on January 31, 2027. You may ask for a fair hearing.', NE).kind).toBe('termination');
  });
  it('admits when it does not know', () => { expect(explainLetter('Your library book is late', NE).kind).toBe('unknown'); });
  it('reads English, Spanish and numeric dates and drops impossible ones', () => { expect(findDates('Dec 1, 2026 y 5 de enero de 2027, 02/30/2027')).toEqual(['2026-12-01', '2027-01-05']); });
  it('reads a payslip', () => { expect(readPayslip('ACME\nPay period 12/01/2026 - 12/14/2026\nTotal Hours 62.50\nGross Pay $1,012.50')).toEqual({ hours: 62.5, income: 1012.5, periodStart: '2026-12-01', periodEnd: '2026-12-14' }); });
});
it('never mentions Medicaid or health in a text', () => { for (const l of ['en', 'es'] as const) for (const s of [sms.otp(l, '1'), sms.notice(l, '2027-01-04', 3), sms.renewal(l, '2027-01-04', 1, 5), sms.help(l)]) expect(s).not.toMatch(/medicaid|health|salud|coverage|cobertura/i); });
it('sends at 10:00 local time in winter and summer', () => { expect(at10am('2026-12-26', 'America/Chicago').toISOString()).toBe('2026-12-26T16:00:00.000Z'); expect(at10am('2026-07-01', 'America/Chicago').toISOString()).toBe('2026-07-01T15:00:00.000Z'); });
it('detects tampered ciphertext', () => { const x = Buffer.from(encryptText('hola'), 'base64'); expect(decryptText(x.toString('base64'))).toBe('hola'); x[x.length - 1] ^= 1; expect(() => decryptText(x.toString('base64'))).toThrow(); });
