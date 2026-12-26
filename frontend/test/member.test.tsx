import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { fakeApi, open, person, reply } from './fake';

const month = (over = {}) => ({ month: '2026-12', met: false, route: null, hours: 20, hoursBy: { work: 20, community_service: 0, work_program: 0, education: 0 }, incomeCents: 0, halfTimeSchool: false, hoursNeeded: 60, incomeNeededCents: 58000, ...over });
const member = (over = {}) => ({ id: 'm1', displayName: 'Rosa T.', language: 'en', assignedToId: null, status: 'urgent', reasons: ['state_notice_open', 'no_qualifying_month'], met: false, deadline: '2027-01-18', daysLeft: 24, noticeOpen: true, hours: 20, hoursNeeded: 60, incomeCents: 0, pendingDocuments: 0, smsActive: true, outcome: null, phoneLast4: '0100', periodStart: '2026-07-01', renewalDue: '2027-06-30', noticeDate: '2026-12-20', noticeReceivedOn: null, noticeDueOn: '2027-01-18', seasonalWorker: false, requiredHours: 80, requiredIncomeCents: 58000, submit: [{ label: 'Phone', value: '855-632-7633' }], activities: [], exemptions: [],
  evaluation: { months: [month()], current: month(), qualifyingMonths: [], requiredMonths: 1, notice: { printed: true, received: '2026-12-25', presumed: true, respondBy: '2027-01-18', coverageCouldEndBy: '2027-02-28' }, plan: { hoursNeeded: 60, incomeNeededCents: 58000, daysLeftInMonth: 6, hoursPerDay: 10, achievable: false } }, ...over });

it('signs a member in by phone code', async () => {
  const calls = fakeApi({ 'POST /v1/otp/request': { sent: true, devCode: '123456' }, 'POST /v1/otp/verify': { accessToken: 't', user: person('MEMBER') }, 'GET /v1/members/me': member() }); open('/');
  await userEvent.type(await screen.findByLabelText('Your cell phone number'), '402 555 0100'); await userEvent.click(screen.getByRole('button', { name: 'Text me a code' }));
  await userEvent.type(await screen.findByLabelText('6-digit code'), '123456'); await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('Hi, Rosa T.')).toBeInTheDocument(); expect(calls.find((c) => c.path === '/v1/otp/verify')?.body).toEqual({ phone: '402 555 0100', code: '123456' });
});
it('leads with the date printed on the state letter and tells the truth when the month cannot be saved', async () => {
  fakeApi({ 'GET /v1/members/me': member() }, person('MEMBER')); open('/me');
  expect(await screen.findByText(/Answer the state by January 18, 2027/)).toBeInTheDocument(); expect(screen.getByText('This is the date printed on your letter.')).toBeInTheDocument(); expect(screen.getByText(/not enough time for the full hours/)).toBeInTheDocument();
});
it('switches every word of the home screen to Spanish and remembers it', async () => {
  fakeApi({ 'GET /v1/members/me': member() }, person('MEMBER')); open('/me');
  await userEvent.click(await screen.findByRole('button', { name: 'Español' }));
  expect(await screen.findByText('Hola, Rosa T.')).toBeInTheDocument(); expect(screen.getByText(/18 de enero de 2027/)).toBeInTheDocument(); expect(screen.getByRole('link', { name: 'Agregar horas' })).toBeInTheDocument();
  await waitFor(() => expect(document.documentElement.lang).toBe('es')); expect(localStorage.getItem('lang')).toBe('es');
});
it('refuses 30 hours in one day, then sends one entry with a retry-safe id', async () => {
  const calls = fakeApi({ 'GET /v1/members/me': member(), 'POST /v1/members/me/activities': member() }, person('MEMBER')); open('/me/add');
  const hours = await screen.findByLabelText('Hours'); await userEvent.type(hours, '30'); await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByText(/One day has 24 hours at most/)).toBeInTheDocument();
  await userEvent.clear(hours); await userEvent.type(hours, '7.5'); await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Hi, Rosa T.'); const sent = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/activities')); expect(sent).toHaveLength(1); expect(sent[0].body).toMatchObject({ kind: 'work', hours: 7.5, clientId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
});
it('shows a new proof PDF as not sent yet', async () => {
  fakeApi({ 'GET /v1/members/me': member(), 'GET /v1/members/me/submissions': [{ id: 's1', months: ['2026-12'], status: 'prepared', method: null, submittedOn: null, confirmation: null, createdAt: '2026-12-26T00:00:00Z', url: '#' }] }, person('MEMBER')); open('/me/send');
  expect(await screen.findByText('Not sent yet')).toBeInTheDocument(); expect(screen.queryByText('The state returned it')).toBeNull();
});
it('lets staff text only the members they picked and says who was skipped', async () => {
  const { evaluation: _e, ...card } = member();
  const calls = fakeApi({ 'GET /v1/members': { items: [card, { ...card, id: 'm2', displayName: 'Dev S.' }], total: 2, counts: { urgent: 2 } }, 'POST /v1/members/remind': { queued: 0, skipped: [{ id: 'm2', reason: 'no_consent' }] } }, person('STAFF')); open('/members');
  await userEvent.click(within(await screen.findByRole('table')).getByLabelText('Select Dev S.')); await userEvent.click(screen.getByRole('button', { name: 'Text a reminder to 1' }));
  expect(await screen.findByText(/1 have not agreed to texts/)).toBeInTheDocument(); expect(calls.find((c) => c.path === '/v1/members/remind')?.body).toEqual({ memberIds: ['m2'] });
});
it('keeps members out of staff screens', async () => { fakeApi({ 'GET /v1/members/me': member() }, person('MEMBER')); open('/members'); expect(await screen.findByText('Hi, Rosa T.')).toBeInTheDocument(); });
it('shows a failed load with a way to retry', async () => { let up = false; fakeApi({ 'GET /v1/members/me': () => (up ? reply(200, member()) : reply(500)) }, person('MEMBER')); open('/me'); const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 }); up = true; await userEvent.click(again); expect(await screen.findByText('Hi, Rosa T.')).toBeInTheDocument(); });
