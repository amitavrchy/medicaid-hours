import { useEffect, useState } from 'react';
import { api } from '../kit/api';
import { useAction, useLoad } from '../kit/hooks';
import { Button, Dialog, Field, FileDrop, Loaded, openSigned, Problem, Select, Status, useToast } from '../kit/ui';
import { useLang } from '../i18n';
import { docLabel } from '../labels';
import type { Activity, Doc, Member, Payslip } from '../types';
import { ActivityForm } from './ActivityForm';

export const isSlip = (d: Doc): d is Doc & { extracted: Payslip } => d.kind === 'payslip' && !!d.extracted && ('hours' in d.extracted) && (!!d.extracted.hours || !!d.extracted.income);
/** Watches a photo until reading finishes. Gives up after half a minute. */
export async function waitForScan(who: string, d: Doc): Promise<Doc> {
  for (let i = 0; d.ocrStatus === 'pending' && i < 40; i++) { await new Promise((r) => setTimeout(r, 750)); d = await api.get<Doc>(`/v1/members/${who}/documents/${d.id}`); }
  return d;
}
export function Documents({ who, activities, onMember }: { who: string; activities: Activity[]; onMember: (m: Member) => void }) {
  const { t, d, m, lang } = useLang(), labels = docLabel(t), toast = useToast();
  const docs = useLoad(() => api.get<Doc[]>(`/v1/members/${who}/documents`), [who]), [kind, setKind] = useState('payslip'), [using, setUsing] = useState<Doc>();
  const add = useAction(async (file: File) => { const x = await api.upload<Doc>(`/v1/members/${who}/documents`, file, { kind }); toast(t('Added', 'Agregado')); await docs.reload(); return x; });
  const open = useAction((id: string) => openSigned(() => api.get<{ url: string }>(`/v1/members/${who}/documents/${id}`)));
  const pending = docs.data?.some((x) => x.ocrStatus === 'pending');
  useEffect(() => { if (!pending) return; const i = setInterval(() => void docs.reload(), 1500), stop = setTimeout(() => clearInterval(i), 40_000); return () => { clearInterval(i); clearTimeout(stop); }; }, [pending]); // eslint-disable-line
  return <div className="stack"><Field label={t('What are you adding?', '¿Qué va a agregar?')}><Select value={kind} onChange={setKind} options={Object.entries(labels).filter(([k]) => k !== 'state_letter')} /></Field>
    <FileDrop accept="image/png,image/jpeg,application/pdf" busy={add.busy} onFile={(f) => void add.run(f)} label={t('Take a photo or choose a file', 'Tome una foto o elija un archivo')} hint={kind === 'payslip' ? t('We read the hours and pay from a clear photo.', 'Leemos las horas y el pago de una foto clara.') : undefined} /><Problem error={add.error ?? open.error} />
    <Loaded from={docs}>{(rows) => rows.length ? <ul className="list">{rows.map((x) => { const used = activities.some((a) => a.documentId === x.id); return <li key={x.id}><div><strong>{labels[x.kind] ?? x.kind}</strong><div className="sub">{x.month ? m(x.month) : d(new Date(x.createdAt).toLocaleDateString('en-CA'))}</div>
      <div>{x.ocrStatus === 'pending' ? <Status tone="neutral">{t('Reading the photo', 'Leyendo la foto')}</Status> : x.status === 'accepted' ? <Status tone="good">{t('Accepted by your helper', 'Aceptado por su ayudante')}</Status> : x.status === 'rejected' ? <Status tone="bad">{t('Needs a new copy', 'Necesita otra copia')}</Status> : <Status tone="neutral">{t('Waiting for a check', 'En espera de revisión')}</Status>}</div>{x.reviewNote && <p>{x.reviewNote}</p>}
      {isSlip(x) && !used && x.status !== 'rejected' && <p>{[x.extracted.hours && `${x.extracted.hours} ${t('hours', 'horas')}`, x.extracted.income && x.extracted.income.toLocaleString(lang, { style: 'currency', currency: 'USD' })].filter(Boolean).join(', ')}</p>}{used && <p className="sub">{t('Hours added', 'Horas agregadas')}</p>}</div>
      <div className="stack" style={{ gap: '.4rem' }}>{x.kind === 'payslip' && !used && x.status !== 'rejected' && x.ocrStatus !== 'pending' && <Button kind="primary" onClick={() => setUsing(x)}>{t('Add these hours', 'Agregar estas horas')}</Button>}<Button onClick={() => void open.run(x.id)}>{t('Open', 'Abrir')}</Button></div></li>; })}</ul> : <p>{t('Nothing here yet. Payslips, a letter from your boss, or a school schedule all work as proof.', 'Todavía no hay nada. Sirven como prueba los talones de pago, una carta de su jefe o un horario escolar.')}</p>}</Loaded>
    <Dialog open={!!using} onClose={() => setUsing(undefined)} title={t('Add hours from this payslip', 'Agregar horas de este talón')}>{using && <ActivityForm who={who} from={{ documentId: using.id, slip: isSlip(using) ? using.extracted : { hours: null, income: null, periodStart: null, periodEnd: null } }} onDone={(x) => { setUsing(undefined); onMember(x); toast(t('Hours added', 'Horas agregadas')); }} />}</Dialog></div>;
}
