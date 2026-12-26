import { money } from '../kit/format';
import { useLang } from '../i18n';
import { kindLabel, routeLabel } from '../labels';
import type { Month } from '../types';

/** Eighty cells, one per hour. Each column is an eight-hour day, so ten full columns are the month's goal. */
export function Punch({ hours, goal = 80 }: { hours: number; goal?: number }) {
  return <div className="punch" aria-hidden="true">{Array.from({ length: goal }, (_, i) => { const f = Math.max(0, Math.min(1, hours - i)); return <i key={i} data-on={f > 0 ? '' : undefined} style={{ '--fill': `${f * 100}%`, '--i': i } as React.CSSProperties} />; })}</div>;
}
export function HoursCard({ m, goal, incomeGoal }: { m: Month; goal: number; incomeGoal: number }) {
  const { t, m: monthName, hrs } = useLang(), kinds = kindLabel(t), parts = Object.entries(m.hoursBy).filter(([, h]) => h > 0) as [keyof Month['hoursBy'], number][];
  return <section className="card80" aria-label={t('Hours this month', 'Horas de este mes')}><header><h2>{monthName(m.month)}</h2><p className="count"><b>{hrs(m.hours)}</b> {t(`of ${goal} hours`, `de ${goal} horas`)}</p></header><Punch hours={m.hours} goal={goal} />
    <p>{m.met ? m.route === 'hours' ? t('You reached the hours for this month.', 'Ya completó las horas de este mes.') : t(`This month already counts: ${routeLabel(t)[m.route!].toLowerCase()}.`, `Este mes ya cuenta: ${routeLabel(t)[m.route!].toLowerCase()}.`)
      : t(`${hrs(m.hoursNeeded)} more hours, or ${money(m.incomeNeededCents / 100)} more in pay before taxes, and this month counts.`, `Con ${hrs(m.hoursNeeded)} horas más, o ${money(m.incomeNeededCents / 100)} más de ingreso bruto, este mes cuenta.`)}</p>
    {(parts.length > 0 || m.incomeCents > 0) && <ul className="split-kinds">{parts.map(([k, h]) => <li key={k}>{kinds[k]} <b>{hrs(h)}</b></li>)}{m.incomeCents > 0 && <li>{t('Pay', 'Pago')} <b>{money(m.incomeCents / 100, true)}</b> {t(`of ${money(incomeGoal / 100)}`, `de ${money(incomeGoal / 100)}`)}</li>}</ul>}</section>;
}
export function Months({ months, current }: { months: Month[]; current: string }) {
  const { t, m, hrs } = useLang(), routes = routeLabel(t);
  return <ul className="months">{months.map((x) => <li key={x.month} data-met={x.met} data-now={x.month === current}><strong>{m(x.month)}</strong><span>{x.met ? <>{t('Counts', 'Cuenta')}: {routes[x.route!].toLowerCase()}</> : x.month > current ? t('Not started', 'Sin empezar') : `${hrs(x.hours)} ${t('hours', 'horas')}`}</span></li>)}</ul>;
}
