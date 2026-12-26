import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeApi, open, person } from './fake';

const boss = person('ORG_ADMIN', { orgId: 'o1', org: { id: 'o1', name: 'Org' } });
const plan = { mode: 'simulated', status: 'trial', trialEndsAt: '2027-01-20T12:00:00Z', planUntil: null, endsAfterPeriod: false, unit: 'veterinarian', unitCents: 2900, count: 2, monthlyCents: 5800, limits: 'You can still export, but not add people.', canManageCard: false, invoices: [] };

it('shows what the trial means and what the plan costs', async () => {
  fakeApi({ 'GET /v1/billing': plan }, boss); open('/billing');
  expect(await screen.findByText(/until January 20, 2027. After that, you can still export/)).toBeInTheDocument();
  expect(screen.getByText('$58.00 a month')).toBeInTheDocument(); expect(screen.getByText(/for 2 veterinarians, \$29.00 each/)).toBeInTheDocument();
});
it('finishes a test payment and shows the running plan', async () => {
  let now: object = plan;
  const calls = fakeApi({ 'GET /v1/billing': () => ({ status: 200, body: now }), 'POST /v1/billing/test/p1': () => { now = { ...plan, status: 'active', planUntil: '2027-02-20T12:00:00Z', invoices: [{ id: 'i', amountCents: 5800, quantity: 2, paidAt: '2027-01-20T12:00:00Z' }] }; return { status: 200, body: now }; }, 'PATCH /v1/billing': () => { now = { ...now, endsAfterPeriod: true }; return { status: 200, body: now }; } }, boss);
  open('/billing/test/p1');
  await userEvent.click(await screen.findByRole('button', { name: 'Finish the test payment' }));
  expect(await screen.findByText('The next payment is on February 20, 2027.')).toBeInTheDocument(); expect(screen.getByRole('cell', { name: '$58.00' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Stop the plan' }));
  expect(await screen.findByText(/The plan stops on February 20, 2027/)).toBeInTheDocument(); expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ ending: true });
});
