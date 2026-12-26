import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, query } from '../kit/api';
import { plural, shortDay, today } from '../kit/format';
import { useAction, useDebounced, useForm, useLoad, useTitle } from '../kit/hooks';
import { Button, Check, Dialog, Empty, Field, Input, Loaded, Notice, Pager, Problem, Select, Status, useToast } from '../kit/ui';
import { REASONS, STATUS } from '../labels';
import { APP, Card, Member, StatusCode } from '../types';

const SKIP: Record<string, string> = { no_consent: 'have not agreed to texts', deadline_passed: 'are past the deadline, so call them instead', already_sent_today: 'already got a text today' };
const plusMonths = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
function AddMember({ onDone }: { onDone: (m: Member) => void }) {
  const f = useForm({ displayName: '', phone: '', language: 'en', periodStart: today(), renewalDue: plusMonths(today(), 6), smsConsent: false, seasonalWorker: false }, (v) => ({ displayName: v.displayName.trim() ? undefined : 'Enter a name', phone: v.phone.replace(/\D/g, '').replace(/^1/, '').length === 10 ? undefined : 'Enter a 10-digit phone number', renewalDue: v.renewalDue > v.periodStart ? undefined : 'Must be after the period starts' }),
    async (v) => onDone(await api.post<Member>('/v1/members', { ...v, displayName: v.displayName.trim() })));
  const v = f.values;
  return <form {...f.bind} className="stack"><Problem error={f.error} /><Field label="Name to show" hint="First name and last initial is enough. Leave out Medicaid and Social Security numbers." error={f.errors.displayName}><Input maxLength={80} value={v.displayName} onChange={(x) => f.set('displayName', x)} /></Field>
    <div className="cols"><Field label="Cell phone" error={f.errors.phone}><Input type="tel" value={v.phone} onChange={(x) => f.set('phone', x)} /></Field><Field label="Language"><Select value={v.language} onChange={(x) => f.set('language', x)} options={[['en', 'English'], ['es', 'Spanish']]} /></Field></div>
    <div className="cols"><Field label="Coverage period started"><Input type="date" value={v.periodStart} onChange={(x) => f.set('periodStart', x)} /></Field><Field label="Renewal due" error={f.errors.renewalDue}><Input type="date" value={v.renewalDue} onChange={(x) => f.set('renewalDue', x)} /></Field></div>
    <Check checked={v.smsConsent} onChange={(x) => f.set('smsConsent', x)}>They agreed to get reminder texts. Read it to them: message and data rates may apply, and they can reply STOP at any time.</Check><Check checked={v.seasonalWorker} onChange={(x) => f.set('seasonalWorker', x)}>Seasonal worker</Check><div><Button type="submit" kind="primary" busy={f.busy}>Add member</Button></div></form>;
}
export default function Members() {
  useTitle('Members', APP);
  const [status, setStatus] = useState(''), [search, setSearch] = useState(''), [mine, setMine] = useState(false), [page, setPage] = useState(1), [picked, setPicked] = useState<Set<string>>(new Set()), [adding, setAdding] = useState(false), [told, setTold] = useState<string>();
  const s = useDebounced(search), go = useNavigate(), toast = useToast();
  const list = useLoad(() => api.get<{ items: Card[]; total: number; counts: Partial<Record<StatusCode, number>> }>(`/v1/members${query({ search: s, status, mine: mine && 'true', page })}`), [s, status, mine, page]);
  const remind = useAction(async () => { const r = await api.post<{ queued: number; skipped: { id: string; reason: string }[] }>('/v1/members/remind', { memberIds: [...picked] }); const by = Object.entries(SKIP).map(([k, l]) => [r.skipped.filter((x) => x.reason === k).length, l] as const).filter(([n]) => n); setTold([`${plural(r.queued, 'text')} queued.`, ...by.map(([n, l]) => `${n} ${l}.`)].join(' ')); setPicked(new Set()); });
  const csv = useAction(() => api.download('/v1/members.csv', 'members.csv'));
  const flip = (ids: string[], on: boolean) => setPicked((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  return <><header className="page-head"><h1>Members</h1><div className="row"><Button busy={csv.busy} onClick={() => void csv.run()}>Download list</Button><Button kind="primary" onClick={() => setAdding(true)}>Add a member</Button></div></header><Problem error={csv.error ?? remind.error} />
    {told && <Notice tone="info" action={<Button onClick={() => setTold(undefined)}>Close</Button>}>{told}</Notice>}
    <div className="tabs" role="group" aria-label="Filter by status"><button type="button" aria-pressed={!status} onClick={() => { setStatus(''); setPage(1); }}>Everyone</button>{(Object.keys(STATUS) as StatusCode[]).map((k) => <button key={k} type="button" aria-pressed={status === k} onClick={() => { setStatus(k); setPage(1); }}>{STATUS[k][1]} {list.data?.counts[k] ?? 0}</button>)}</div>
    <div className="filters"><Field label="Find a member"><Input type="search" value={search} onChange={(v) => { setSearch(v); setPage(1); }} /></Field><div style={{ paddingBottom: '.6rem' }}><Check checked={mine} onChange={(v) => { setMine(v); setPage(1); }}>Only mine</Check></div><Button kind="primary" disabled={!picked.size} busy={remind.busy} onClick={() => void remind.run()}>{picked.size ? `Text a reminder to ${picked.size}` : 'Select members to text them'}</Button></div>
    <Loaded from={list}>{({ items, total }) => items.length ? <><div className="table-wrap"><table><thead><tr><th><input type="checkbox" aria-label="Select everyone on this page" checked={items.every((i) => picked.has(i.id))} onChange={(e) => flip(items.map((i) => i.id), e.target.checked)} /></th><th>Member</th><th>Status</th><th>Next deadline</th><th>This month</th><th>Papers to check</th></tr></thead><tbody>
      {items.map((c) => <tr key={c.id} className="link" onClick={(e) => { if (!(e.target as HTMLElement).closest('input,a')) go(`/members/${c.id}`); }}><td><input type="checkbox" aria-label={`Select ${c.displayName}`} checked={picked.has(c.id)} onChange={(e) => flip([c.id], e.target.checked)} /></td><th scope="row"><Link to={`/members/${c.id}`}>{c.displayName}</Link>{c.language === 'es' && <div className="hint">Spanish</div>}</th><td><Status tone={STATUS[c.status][0]}>{STATUS[c.status][1]}</Status>{c.reasons[0] && <div className="hint">{REASONS[c.reasons[0]]}</div>}</td><td>{shortDay(c.deadline)}<div className="hint">{c.daysLeft < 0 ? `${plural(-c.daysLeft, 'day')} ago` : c.daysLeft === 0 ? 'Today' : `${plural(c.daysLeft, 'day')} left`}</div></td>
        <td><div className="meter">{c.hours} of 80 hours<span style={{ '--fill': `${Math.min(100, (c.hours / 80) * 100)}%` } as React.CSSProperties} /></div></td><td>{c.pendingDocuments || ''}</td></tr>)}</tbody></table></div><Pager page={page} total={total} onPage={setPage} /></>
      : search || status || mine ? <Empty title="No members match" action={<Button onClick={() => { setSearch(''); setStatus(''); setMine(false); }}>Clear filters</Button>} /> : <Empty title="No members yet" action={<Button kind="primary" onClick={() => setAdding(true)}>Add a member</Button>}>Add someone and they can sign in with their phone number right away.</Empty>}</Loaded>
    <Dialog open={adding} onClose={() => setAdding(false)} title="Add a member"><AddMember onDone={(m) => { setAdding(false); toast(`${m.displayName} added`); go(`/members/${m.id}`); }} /></Dialog></>;
}
