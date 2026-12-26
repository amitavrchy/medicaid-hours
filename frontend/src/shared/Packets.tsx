import { useState } from 'react';
import { api } from '../kit/api';
import { today } from '../kit/format';
import { useAction, useForm, useLoad } from '../kit/hooks';
import { Button, Check, Dialog, Field, Input, Loaded, Notice, openSigned, Problem, Select, Status, useToast } from '../kit/ui';
import { useLang } from '../i18n';
import type { Member, Packet } from '../types';

const isUrl = (v: string) => /^https:\/\//.test(v);
export function HowToSend({ m }: { m: Member }) {
  const { t } = useLang();
  const label: Record<string, string> = { Phone: t('Phone', 'Teléfono'), Mail: t('Mail', 'Correo') };
  return <><h2>{t('Ways to send it', 'Formas de enviarlo')}</h2><p>{t('First compare the address and phone number with your letter from the state. If they differ, use the ones in the letter.', 'Primero compare la dirección y el teléfono con la carta del estado. Si son distintos, use los de la carta.')}</p><ul className="list">{m.submit.map((s) => <li key={s.label}><div><strong>{label[s.label] ?? s.label}</strong><div>{isUrl(s.value) ? <a href={s.value} target="_blank" rel="noreferrer">{s.value.replace('https://', '')}</a> : /^[\d-]+$/.test(s.value) ? <a href={`tel:${s.value}`}>{s.value}</a> : t(s.value, 'Use la dirección impresa en su aviso')}</div></div></li>)}</ul></>;
}
function Sent({ who, p, onDone }: { who: string; p: Packet; onDone: (m: Member) => void }) {
  const { t } = useLang();
  const f = useForm({ method: 'online', submittedOn: today(), confirmation: '' }, () => ({}), async (v) => onDone(await api.patch<Member>(`/v1/members/${who}/submissions/${p.id}`, { status: 'submitted', method: v.method, submittedOn: v.submittedOn, ...(v.confirmation.trim() ? { confirmation: v.confirmation.trim() } : {}) })));
  return <form {...f.bind} className="stack"><Problem error={f.error} /><Field label={t('How did you send it?', '¿Cómo lo envió?')}><Select value={f.values.method} onChange={(v) => f.set('method', v)} options={[['online', t('Online', 'En línea')], ['phone', t('By phone', 'Por teléfono')], ['mail', t('By mail', 'Por correo')], ['in_person', t('In person', 'En persona')]]} /></Field>
    <Field label={t('Date', 'Fecha')}><Input type="date" max={today()} value={f.values.submittedOn} onChange={(v) => f.set('submittedOn', v)} /></Field><Field label={t('Confirmation number (optional)', 'Número de confirmación (opcional)')} hint={t('Keep a screenshot or receipt too.', 'Guarde también una captura o recibo.')}><Input maxLength={100} value={f.values.confirmation} onChange={(v) => f.set('confirmation', v)} /></Field><div><Button type="submit" kind="primary" busy={f.busy}>{t('Save', 'Guardar')}</Button></div></form>;
}
export function Packets({ who, m: member, onMember, staff }: { who: string; m: Member; onMember: (m: Member) => void; staff?: boolean }) {
  const { t, m, d } = useLang(), toast = useToast(), now = member.evaluation.current.month, past = member.evaluation.months.filter((x) => x.month <= now);
  const [picked, setPicked] = useState<string[]>(member.evaluation.qualifyingMonths.filter((x) => x <= now).slice(-1)), [sending, setSending] = useState<Packet>();
  const list = useLoad(() => api.get<Packet[]>(`/v1/members/${who}/submissions`), [who]);
  const make = useAction(async () => { await api.post(`/v1/members/${who}/submissions`, { months: picked }); toast(t('Your summary is ready', 'Su resumen está listo')); await list.reload(); });
  // Links expire after five minutes, so each click asks for a fresh one.
  const open = useAction((id: string) => openSigned(async () => (await api.get<Packet[]>(`/v1/members/${who}/submissions`)).find((x) => x.id === id)!));
  const set = useAction(async (p: Packet, status: string) => { onMember(await api.patch<Member>(`/v1/members/${who}/submissions/${p.id}`, { status })); await list.reload(); });
  return <div className="stack"><p>{t('Choose the months to show the state. We put your hours and photos into one PDF.', 'Elija los meses que quiere mostrar al estado. Ponemos sus horas y fotos en un solo PDF.')}</p>
    <div className="stack" style={{ gap: '.5rem' }}>{past.map((x) => <Check key={x.month} checked={picked.includes(x.month)} onChange={(on) => setPicked((s) => (on ? [...s, x.month] : s.filter((y) => y !== x.month)))}>{m(x.month)}{x.met ? ` (${t('counts', 'cuenta')})` : ''}</Check>)}</div>
    {picked.some((x) => !past.find((y) => y.month === x)?.met) && <Notice tone="warn">{t('One of these months does not meet the requirement yet. You can still make the PDF.', 'Uno de estos meses todavía no cumple el requisito. Aun así puede crear el PDF.')}</Notice>}
    <Problem error={make.error ?? set.error ?? open.error} /><div><Button kind="primary" disabled={!picked.length} busy={make.busy} onClick={() => void make.run()}>{t('Make the PDF', 'Crear el PDF')}</Button></div>
    <Loaded from={list}>{(rows) => rows.length ? <ul className="list">{rows.map((p) => <li key={p.id}><div><strong>{p.months.map(m).join(', ')}</strong><div>{p.status === 'prepared' ? <Status tone="warn">{t('Not sent yet', 'Aún no enviado')}</Status> : p.status === 'submitted' ? <Status tone="info">{t('Sent', 'Enviado')} {d(p.submittedOn)}</Status> : p.status === 'accepted' ? <Status tone="good">{t('The state accepted it', 'El estado lo aceptó')}</Status> : <Status tone="bad">{t('The state returned it', 'El estado lo devolvió')}</Status>}</div>{p.confirmation && <div className="sub">{t('Confirmation', 'Confirmación')} {p.confirmation}</div>}</div>
      <div className="stack" style={{ gap: '.4rem' }}><Button onClick={() => void open.run(p.id)}>{t('Open PDF', 'Abrir PDF')}</Button>{(p.status === 'prepared' || p.status === 'rejected') && <Button kind="primary" onClick={() => setSending(p)}>{t('I sent it', 'Ya lo envié')}</Button>}{staff && p.status === 'submitted' && <><Button busy={set.busy} onClick={() => void set.run(p, 'accepted')}>State accepted</Button><Button busy={set.busy} onClick={() => void set.run(p, 'rejected')}>State returned it</Button></>}</div></li>)}</ul> : null}</Loaded>
    <Dialog open={!!sending} onClose={() => setSending(undefined)} title={t('When did you send it?', '¿Cuándo lo envió?')}>{sending && <Sent who={who} p={sending} onDone={async (x) => { setSending(undefined); onMember(x); await list.reload(); }} />}</Dialog></div>;
}
