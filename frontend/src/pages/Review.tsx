import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../i18n';
import { api } from '../kit/api';
import { day, money, month, plural } from '../kit/format';
import { useAction, useLoad, useTitle } from '../kit/hooks';
import { Button, Dialog, Empty, Field, Input, Loaded, openSigned, Problem, Select, Status, useToast } from '../kit/ui';
import { docLabel } from '../labels';
import { ActivityForm } from '../shared/ActivityForm';
import { isSlip } from '../shared/Documents';
import { APP, Doc } from '../types';

const FIX = ['The photo is too blurry to read. Please take it again in good light.', 'Part of the page is cut off. Please show all four corners.', 'The dates are missing. Please add a page that shows them.', 'This paper is for a different person or month.'];
export function Paper({ d, onChange, used }: { d: Doc; onChange: () => void; used?: boolean }) {
  const { t } = useLang(), toast = useToast(), [asking, setAsking] = useState(false), [note, setNote] = useState(''), [adding, setAdding] = useState(false);
  const review = useAction(async (status: string, n?: string) => { await api.patch(`/v1/members/${d.memberId}/documents/${d.id}/review`, { status, ...(n ? { note: n } : {}) }); setAsking(false); toast(status === 'accepted' ? 'Accepted' : 'The member will see what to fix'); onChange(); });
  const open = useAction(() => openSigned(() => api.get<{ url: string }>(`/v1/members/${d.memberId}/documents/${d.id}`)));
  return <li><div className="stack" style={{ gap: '.25rem' }}><strong>{docLabel(t)[d.kind] ?? d.kind}{d.member && <> from <Link to={`/members/${d.member.id}`}>{d.member.displayName}</Link></>}</strong><span className="sub">{d.month && `For ${month(d.month)}. `}Added {day(d.createdAt)}</span>
    {isSlip(d) && <span>Read from the photo: {[d.extracted.hours && plural(d.extracted.hours, 'hour'), d.extracted.income && money(d.extracted.income, true)].filter(Boolean).join(', ')}</span>}{d.extracted && 'en' in d.extracted && <span>{d.extracted.en}</span>}
    {d.status !== 'pending' && <span><Status tone={d.status === 'accepted' ? 'good' : 'bad'}>{d.status === 'accepted' ? 'Accepted' : 'Sent back'}</Status>{d.reviewNote && ` ${d.reviewNote}`}</span>}<Problem error={review.error ?? open.error} /></div>
    <div className="row" style={{ justifyContent: 'end' }}><Button onClick={() => void open.run()}>Open</Button>{d.kind === 'payslip' && used === false && d.status !== 'rejected' && <Button onClick={() => setAdding(true)}>Add its hours</Button>}{d.status !== 'accepted' && <Button kind="primary" busy={review.busy} onClick={() => void review.run('accepted')}>Accept</Button>}{d.status === 'pending' && <Button onClick={() => setAsking(true)}>Send back</Button>}</div>
    <Dialog open={asking} onClose={() => setAsking(false)} title="What should the member fix?"><form className="stack" onSubmit={(e) => { e.preventDefault(); if (note.trim()) void review.run('rejected', note.trim()); }}><Field label="Common reasons"><Select value={FIX.includes(note) ? note : ''} placeholder="Write my own" onChange={setNote} options={FIX.map((x) => [x, x] as const)} /></Field><Field label="Message to the member"><Input maxLength={300} value={note} onChange={setNote} /></Field><Problem error={review.error} /><div><Button type="submit" kind="primary" disabled={!note.trim()} busy={review.busy}>Send back</Button></div></form></Dialog>
    <Dialog open={adding} onClose={() => setAdding(false)} title="Add hours from this payslip"><ActivityForm who={d.memberId} from={{ documentId: d.id, slip: isSlip(d) ? d.extracted : { hours: null, income: null, periodStart: null, periodEnd: null } }} onDone={() => { setAdding(false); toast('Hours added'); onChange(); }} /></Dialog></li>;
}
export default function Review() {
  useTitle('Papers to check', APP);
  const list = useLoad(() => api.get<Doc[]>('/v1/review-queue'), []);
  return <><header className="stack"><h1>Papers to check</h1><p>Oldest first. Accept a paper when it is readable and shows the right person and dates.</p></header><Loaded from={list}>{(rows) => rows.length ? <ul className="list">{rows.map((d) => <Paper key={d.id} d={d} onChange={() => void list.reload()} />)}</ul> : <Empty title="Nothing is waiting">New photos from members show up here.</Empty>}</Loaded></>;
}
