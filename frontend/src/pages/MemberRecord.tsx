import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLang } from '../i18n';
import { api, User } from '../kit/api';
import { useUser } from '../kit/auth';
import { money, moment, plural, shortDay, today } from '../kit/format';
import { useAction, useLoad, useTitle } from '../kit/hooks';
import { Button, Dialog, Field, Input, Loaded, Problem, Select, Status, useToast } from '../kit/ui';
import { kindLabel, OUTCOMES, REASONS, STATUS } from '../labels';
import { ActivityForm } from '../shared/ActivityForm';
import { HoursCard, Months } from '../shared/HoursCard';
import { HowToSend, Packets } from '../shared/Packets';
import { APP, Doc, Member, Rules } from '../types';
import { Paper } from './Review';

function Notes({ id }: { id: string }) {
  const list = useLoad(() => api.get<{ id: string; body: string; createdAt: string }[]>(`/v1/members/${id}/notes`), [id]), [body, setBody] = useState('');
  const add = useAction(async () => { await api.post(`/v1/members/${id}/notes`, { body: body.trim() }); setBody(''); await list.reload(); });
  return <section className="stack"><h2>Staff notes</h2><form className="stack" onSubmit={(e) => { e.preventDefault(); if (body.trim()) void add.run(); }}><Field label="New note" hint="Members cannot see notes. Leave out diagnoses and treatment details."><Area value={body} onChange={setBody} /></Field><Problem error={add.error} /><div><Button type="submit" busy={add.busy} disabled={!body.trim()}>Add note</Button></div></form>
    <Loaded from={list}>{(rows) => <>{rows.map((n) => <div key={n.id} className="note"><p>{n.body}</p><p className="hint">{moment(n.createdAt)}</p></div>)}</>}</Loaded></section>;
}
const Area = ({ value, onChange, ...p }: { value: string; onChange: (v: string) => void }) => <textarea className="input" maxLength={2000} style={{ minHeight: '5rem' }} value={value} onChange={(e) => onChange(e.target.value)} {...p} />;
function Texts({ id }: { id: string }) {
  const list = useLoad(() => api.get<{ id: string; body: string; status: string; sendAt: string; sentAt: string | null }[]>(`/v1/members/${id}/messages`), [id]);
  const L: Record<string, [Parameters<typeof Status>[0]['tone'], string]> = { queued: ['neutral', 'Planned'], sending: ['neutral', 'Sending'], sent: ['good', 'Sent'], simulated: ['warn', 'Test mode, not sent'], failed: ['bad', 'Could not send'] };
  return <section className="stack"><h2>Texts</h2><Loaded from={list}>{(rows) => rows.length ? <ul className="list">{rows.map((n) => <li key={n.id}><div><p>{n.body}</p><p className="sub">{moment(n.sentAt ?? n.sendAt)}</p></div><Status tone={L[n.status]?.[0] ?? 'neutral'}>{L[n.status]?.[1] ?? n.status}</Status></li>)}</ul> : <p>No texts planned. Texts go out only when a deadline is near and the member agreed to them.</p>}</Loaded></section>;
}
function Details({ m, save }: { m: Member; save: (m: Member) => void }) {
  const me = useUser(), toast = useToast(), team = useLoad(async () => (me.role === 'ORG_ADMIN' ? api.get<User[]>('/v1/team') : [me]), [me.id]);
  const [v, setV] = useState({ periodStart: m.periodStart, renewalDue: m.renewalDue, noticeDate: m.noticeDate ?? '', noticeReceivedOn: m.noticeReceivedOn ?? '', noticeDueOn: m.noticeDueOn ?? '' });
  const put = useAction(async (b: object) => { save(await api.patch<Member>(`/v1/members/${m.id}`, b)); toast('Saved'); });
  const people = [...(team.data ?? [])].filter((u) => !u.disabledAt).map((u) => [u.id, u.id === me.id ? `${u.name} (you)` : u.name] as const);
  return <aside className="stack"><div className="panel"><h2>Dates</h2><Field label="Coverage period started"><Input type="date" value={v.periodStart} onChange={(x) => setV({ ...v, periodStart: x })} /></Field><Field label="Renewal due"><Input type="date" value={v.renewalDue} onChange={(x) => setV({ ...v, renewalDue: x })} /></Field>
    <Field label="State notice date" hint="Clear it once the notice is settled."><Input type="date" max={today()} value={v.noticeDate} onChange={(x) => setV({ ...v, noticeDate: x })} /></Field>{v.noticeDate && <Field label="Notice arrived on" hint="Leave empty to use 5 days after the notice date."><Input type="date" max={today()} value={v.noticeReceivedOn} onChange={(x) => setV({ ...v, noticeReceivedOn: x })} /></Field>}{v.noticeDate && <Field label="Answer-by date on the notice" hint="If it prints one. The earlier date always wins."><Input type="date" min={v.noticeDate} value={v.noticeDueOn} onChange={(x) => setV({ ...v, noticeDueOn: x })} /></Field>}
    <Problem error={put.error} /><Button busy={put.busy} onClick={() => void put.run({ periodStart: v.periodStart, renewalDue: v.renewalDue, noticeDate: v.noticeDate || null, noticeReceivedOn: v.noticeDate ? v.noticeReceivedOn || null : null, noticeDueOn: v.noticeDate ? v.noticeDueOn || null : null })}>Save dates</Button></div>
    <div className="panel"><h2>Follow-up</h2><Field label="Handled by"><Select value={m.assignedToId ?? ''} placeholder="Nobody" onChange={(x) => void put.run({ assignedToId: x || null })} options={m.assignedToId && !people.some(([i]) => i === m.assignedToId) ? [...people, [m.assignedToId, 'A colleague'] as const] : people} /></Field><Field label="How it ended"><Select value={m.outcome ?? ''} placeholder="Still open" onChange={(x) => void put.run({ outcome: x || null })} options={OUTCOMES} /></Field>
      <dl className="stack" style={{ gap: '.4rem' }}><div><dt className="hint">Phone</dt><dd>Ends in {m.phoneLast4}</dd></div><div><dt className="hint">Reminder texts</dt><dd>{m.smsActive ? 'On' : 'Off. The member has not agreed, or replied STOP.'}</dd></div></dl></div></aside>;
}
export default function MemberRecord() {
  const { id } = useParams() as { id: string }, load = useLoad(() => api.get<Member>(`/v1/members/${id}`), [id]), docs = useLoad(() => api.get<Doc[]>(`/v1/members/${id}/documents`), [id]), rules = useLoad(() => api.get<Rules>('/v1/rules'), []);
  const { t } = useLang(), kinds = kindLabel(t), toast = useToast(), [adding, setAdding] = useState(false);
  useTitle(load.data?.displayName ?? 'Member', APP);
  const del = useAction(async (a: string) => load.setData(await api.del<Member>(`/v1/members/${id}/activities/${a}`))), ex = useAction(async (e: string, status: string) => load.setData(await api.patch<Member>(`/v1/members/${id}/exemptions/${e}`, { status })));
  return <Loaded from={load}>{(m) => <><header className="stack" style={{ gap: '.5rem' }}><Link to="/members">All members</Link><div className="row"><h1>{m.displayName}</h1><Status tone={STATUS[m.status][0]}>{STATUS[m.status][1]}</Status></div>
    <p>{m.noticeOpen && !m.reasons.includes('state_notice_open') ? `Proof was sent for the state notice. Renewal is due ${shortDay(m.renewalDue)}.` : m.daysLeft < 0 ? `The deadline was ${shortDay(m.deadline)}, ${plural(-m.daysLeft, 'day')} ago.` : `${m.noticeOpen ? 'Answer the state notice' : 'Renewal is due'} by ${shortDay(m.deadline)}, ${plural(m.daysLeft, 'day')} from now.`}{m.reasons.includes('state_notice_open') && m.evaluation.notice && ` Coverage could end by ${shortDay(m.evaluation.notice.coverageCouldEndBy)}.`}</p>{m.reasons.length > 0 && <ul>{m.reasons.map((r) => <li key={r}>{REASONS[r]}</li>)}</ul>}</header>
    <div className="record"><div className="stack" style={{ gap: '2.25rem' }}><HoursCard m={m.evaluation.current} goal={m.requiredHours} incomeGoal={m.requiredIncomeCents} /><Months months={m.evaluation.months} current={m.evaluation.current.month} />
      <section className="stack"><div className="page-head"><h2>Papers</h2></div><Loaded from={docs}>{(rows) => rows.length ? <ul className="list">{rows.map((d) => <Paper key={d.id} d={d} used={m.activities.some((a) => a.documentId === d.id)} onChange={() => { void docs.reload(); void load.reload(); }} />)}</ul> : <p>No papers yet. The member can add photos from their phone.</p>}</Loaded></section>
      <section className="stack"><div className="page-head"><h2>Hours and pay</h2><Button onClick={() => setAdding(true)}>Add hours</Button></div><Problem error={del.error} />{m.activities.length ? <div className="table-wrap"><table><thead><tr><th>Date</th><th>What</th><th className="num">Hours</th><th className="num">Pay</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{m.activities.map((a) => <tr key={a.id}><td>{shortDay(a.date)}</td><td>{kinds[a.kind]}{a.place && `, ${a.place}`}</td><td className="num">{a.halfTime ? 'Half-time' : a.creditHours ? `${a.creditHours} credits` : a.hours}</td><td className="num">{a.incomeCents ? money(a.incomeCents / 100, true) : ''}</td><td className="end"><Button kind="quiet" busy={del.busy} aria-label={`Remove ${kinds[a.kind]} on ${shortDay(a.date)}`} onClick={() => void del.run(a.id)}>Remove</Button></td></tr>)}</tbody></table></div> : <p>No hours logged yet.</p>}</section>
      {m.exemptions.length > 0 && <section className="stack"><h2>Exemptions claimed</h2><Problem error={ex.error} /><ul className="list">{m.exemptions.map((e) => <li key={e.id}><div><strong>{rules.data?.exemptions.find((x) => x.code === e.code)?.en ?? e.code}</strong><div className="sub">From {shortDay(e.startsOn)}{e.endsOn && ` to ${shortDay(e.endsOn)}`}</div></div><div className="row" style={{ justifyContent: 'end' }}><Status tone={e.status === 'confirmed' ? 'good' : e.status === 'rejected' ? 'bad' : 'neutral'}>{e.status === 'confirmed' ? 'Confirmed' : e.status === 'rejected' ? 'Not accepted' : 'Not checked'}</Status>{e.status !== 'confirmed' && <Button busy={ex.busy} onClick={() => void ex.run(e.id, 'confirmed')}>Confirm</Button>}{e.status !== 'rejected' && <Button busy={ex.busy} onClick={() => void ex.run(e.id, 'rejected')}>Do not accept</Button>}</div></li>)}</ul></section>}
      <section className="stack"><h2>Proof for the state</h2><Packets who={id} m={m} staff onMember={load.setData} /><HowToSend m={m} /></section><Texts key={`${m.deadline}${m.smsActive}`} id={id} /><Notes id={id} /></div><Details key={`${m.renewalDue}${m.noticeDate}${m.noticeDueOn}${m.noticeReceivedOn}`} m={m} save={load.setData} /></div>
    <Dialog open={adding} onClose={() => setAdding(false)} title={`Add hours for ${m.displayName}`}><ActivityForm who={id} onDone={(x) => { load.setData(x); setAdding(false); toast('Hours added'); }} /></Dialog></>}</Loaded>;
}
