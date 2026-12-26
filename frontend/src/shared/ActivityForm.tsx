import { useState } from 'react';
import { api } from '../kit/api';
import { today } from '../kit/format';
import { useForm } from '../kit/hooks';
import { Button, Field, Input, Notice, Problem, Select } from '../kit/ui';
import { useLang } from '../i18n';
import { kindLabel } from '../labels';
import type { Kind, Member, Payslip } from '../types';

const num = (v: string) => { const n = Number(v.replace(/[$,\s]/g, '')); return v.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined; };
export function ActivityForm({ who, onDone, from }: { who: string; onDone: (m: Member) => void; from?: { documentId: string; slip: Payslip } }) {
  const { t, d } = useLang(), slip = from?.slip, kinds = kindLabel(t);
  // Made once per form: if a retry arrives twice, the server counts the hours once.
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const f = useForm({ kind: 'work' as Kind, date: slip?.periodEnd && slip.periodEnd <= today() ? slip.periodEnd : today(), hours: slip?.hours ? String(slip.hours) : '', income: slip?.income ? String(slip.income) : '', school: 'credits', credits: '', place: '' }, (v) => {
    const need = t('Enter a number', 'Escriba un número'), school = v.kind === 'education';
    return { date: !v.date ? t('Choose a date', 'Elija una fecha') : v.date > today() ? t('Choose a day that has already happened', 'Elija un día que ya pasó') : undefined,
      hours: (school ? v.school === 'hours' : v.kind !== 'income') && !num(v.hours) ? need : !from && num(v.hours) && num(v.hours)! > 24 && !school ? t('One day has 24 hours at most. For a longer period, add your payslip under Papers.', 'Un día tiene 24 horas como máximo. Para un período más largo, agregue su talón de pago en Papeles.') : undefined,
      income: v.kind === 'income' && !num(v.income) ? need : undefined, credits: school && v.school === 'credits' && !num(v.credits) ? need : undefined };
  }, async (v) => {
    const school = v.kind === 'education';
    const body = { kind: v.kind, date: v.date, clientId, ...(from ? { documentId: from.documentId } : {}), ...(v.place.trim() ? { place: v.place.trim() } : {}),
      ...(school ? v.school === 'half' ? { halfTime: true } : v.school === 'credits' ? { creditHours: num(v.credits) } : { hours: num(v.hours) } : { ...(v.kind !== 'income' ? { hours: num(v.hours) } : {}), ...(num(v.income) ? { income: num(v.income) } : {}) }) };
    const m = await api.post<Member>(`/v1/members/${who}/activities`, body);
    setClientId(crypto.randomUUID()); onDone(m);
  });
  const v = f.values, school = v.kind === 'education', twoMonths = slip?.periodStart && slip.periodEnd && slip.periodStart.slice(0, 7) !== slip.periodEnd.slice(0, 7);
  return <form {...f.bind} className="stack"><Problem error={f.error} />
    {slip && <Notice tone="info">{t('These numbers were read from the photo. Check them against the payslip.', 'Estos números se leyeron de la foto. Compárelos con el talón.')}</Notice>}
    {twoMonths && <Notice tone="warn">{t(`This pay period runs from ${d(slip!.periodStart)} to ${d(slip!.periodEnd)}, so it covers two months. Enter only the hours and pay for one month here.`, `Este período va del ${d(slip!.periodStart)} al ${d(slip!.periodEnd)} y cubre dos meses. Escriba aquí solo las horas y el pago de un mes.`)}</Notice>}
    <Field label={t('What did you do?', '¿Qué hizo?')}><Select value={v.kind} onChange={(k) => f.set('kind', k as Kind)} options={(Object.keys(kinds) as Kind[]).map((k) => [k, kinds[k]] as const)} /></Field>
    <Field label={slip ? t('Last day of the pay period', 'Último día del período') : t('Which day?', '¿Qué día?')} error={f.errors.date}><Input type="date" max={today()} value={v.date} onChange={(x) => f.set('date', x)} /></Field>
    {school && <Field label={t('How is your school time counted?', '¿Cómo se cuenta su tiempo de estudio?')}><Select value={v.school} onChange={(x) => f.set('school', x)} options={[['credits', t('Credit hours this month', 'Créditos este mes')], ['half', t('I am enrolled half-time or more', 'Estoy inscrito medio tiempo o más')], ['hours', t('Class hours', 'Horas de clase')]]} /></Field>}
    {school && v.school === 'credits' && <Field label={t('Credit hours', 'Créditos')} error={f.errors.credits}><Input inputMode="decimal" value={v.credits} onChange={(x) => f.set('credits', x)} /></Field>}
    {(school ? v.school === 'hours' : v.kind !== 'income') && <Field label={t('Hours', 'Horas')} error={f.errors.hours}><Input inputMode="decimal" value={v.hours} onChange={(x) => f.set('hours', x)} /></Field>}
    {(v.kind === 'work' || v.kind === 'income' || v.kind === 'work_program') && <Field label={v.kind === 'income' ? t('Pay before taxes', 'Pago antes de impuestos') : t('Pay before taxes (optional)', 'Pago antes de impuestos (opcional)')} error={f.errors.income}><Input inputMode="decimal" before="$" value={v.income} onChange={(x) => f.set('income', x)} /></Field>}
    <Field label={t('Where? (optional)', '¿Dónde? (opcional)')} hint={t('Employer, school or group', 'Empleador, escuela u organización')}><Input maxLength={120} value={v.place} onChange={(x) => f.set('place', x)} /></Field>
    <div className="actions"><Button type="submit" kind="primary" busy={f.busy}>{t('Save', 'Guardar')}</Button></div></form>;
}
