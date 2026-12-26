import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from './api';
import { day, money, plural } from './format';
import { useAction, useLoad, useTitle } from './hooks';
import { Button, Loaded, Notice, Problem, Status, useToast } from './ui';

export interface Plan { mode: 'off' | 'simulated' | 'stripe'; status: 'off' | 'trial' | 'active' | 'past_due' | 'ended'; trialEndsAt: string; planUntil: string | null; endsAfterPeriod: boolean; unit: string; unitCents: number; count: number; monthlyCents: number; limits: string; canManageCard: boolean; invoices: { id: string; amountCents: number; quantity: number; paidAt: string }[] }
const TONE = { off: 'neutral', trial: 'info', active: 'good', past_due: 'warn', ended: 'bad' } as const;
const NAME = { off: 'Billing is not in use', trial: 'Free trial', active: 'Plan is running', past_due: 'The last payment failed', ended: 'No plan' };

function State({ p, reload }: { p: Plan; reload: () => void }) {
  const toast = useToast();
  const start = useAction(async () => { window.location.assign((await api.post<{ url: string }>('/v1/billing/checkout')).url); });
  const card = useAction(async () => { window.location.assign((await api.post<{ url: string }>('/v1/billing/portal')).url); });
  const ending = useAction(async () => { await api.patch('/v1/billing', { ending: !p.endsAfterPeriod }); toast(p.endsAfterPeriod ? 'Your plan continues' : 'Your plan will stop'); reload(); });
  const running = p.status === 'active' || p.status === 'past_due';
  if (p.status === 'off') return <p>There is nothing to pay here.</p>;
  return <>
    <section className="stack narrow">
      <Status tone={TONE[p.status]}>{NAME[p.status]}</Status>
      {p.status === 'trial' && <p>Your trial runs until {day(p.trialEndsAt)}. {p.limits.replace(/^(You|Members)/, (w) => `After that, ${w === 'You' ? 'you' : 'members'}`)}</p>}
      {p.status === 'ended' && <p>{p.limits}</p>}
      {p.status === 'active' && <p>{p.endsAfterPeriod ? `The plan stops on ${day(p.planUntil)}. Nothing more will be charged.` : `The next payment is on ${day(p.planUntil)}.`}</p>}
      {p.status === 'past_due' && <Notice tone="warn">Check the card on file. We try it again over the next days, and nothing is limited until then.</Notice>}
      <p><strong>{money(p.monthlyCents / 100, true)} a month</strong>{p.unit !== 'organization' && ` for ${plural(p.count, p.unit)}${p.count > 1 ? `, ${money(p.unitCents / 100, true)} each` : ''}`}</p>
      <Problem error={start.error ?? card.error ?? ending.error} />
      <div className="actions">
        {!running && <Button kind="primary" busy={start.busy} onClick={() => void start.run()}>Choose this plan</Button>}
        {p.canManageCard && <Button busy={card.busy} onClick={() => void card.run()}>Change card or see invoices</Button>}
        {running && <Button kind="quiet" busy={ending.busy} onClick={() => void ending.run()}>{p.endsAfterPeriod ? 'Keep the plan' : 'Stop the plan'}</Button>}
      </div>
    </section>
    {p.invoices.length > 0 && <section className="stack"><h2>Payments</h2><div className="table-wrap"><table><thead><tr><th>Paid on</th><th className="num">Amount</th></tr></thead><tbody>{p.invoices.map((i) => <tr key={i.id}><td>{day(i.paidAt)}</td><td className="num">{money(i.amountCents / 100, true)}</td></tr>)}</tbody></table></div></section>}
  </>;
}
export function Billing({ app }: { app: string }) {
  useTitle('Billing', app);
  const plan = useLoad(() => api.get<Plan>('/v1/billing'), []), [q] = useSearchParams();
  return <><header className="stack"><h1>Billing</h1></header>{q.has('paid') && <Notice tone="good">Thank you. It can take a minute until the payment shows here.</Notice>}<Loaded from={plan}>{(p) => <State p={p} reload={plan.reload} />}</Loaded></>;
}

/** Stands in for the card page while no payment provider is connected. No card details are ever asked for here. */
export function TestPayment({ app }: { app: string }) {
  useTitle('Test payment', app);
  const { id } = useParams(), go = useNavigate();
  const pay = useAction(async () => { await api.post(`/v1/billing/test/${id}`); go('/billing', { replace: true }); });
  return <div className="stack narrow"><h1>Test payment</h1><Notice tone="warn" title="No money moves">Payments are in test mode. This page takes the place of the secure card page until a payment provider is connected.</Notice><Problem error={pay.error} /><div className="actions"><Button kind="primary" busy={pay.busy} onClick={() => void pay.run()}>Finish the test payment</Button><Button onClick={() => go('/billing')}>Go back</Button></div></div>;
}
