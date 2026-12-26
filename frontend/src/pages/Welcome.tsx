import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useLang } from '../i18n';
import { api, Session } from '../kit/api';
import { useAuth } from '../kit/auth';
import { DemoDoors } from '../kit/demo';
import { useAction, useForm, useTitle } from '../kit/hooks';
import { Button, Field, Input, Notice, Problem } from '../kit/ui';
import { Punch } from '../shared/HoursCard';
import { APP } from '../types';

export default function Welcome() {
  const { t } = useLang(), { user, start } = useAuth(), go = useNavigate(), [sent, setSent] = useState<{ devCode?: string }>();
  useTitle(t('Count your hours', 'Cuente sus horas'), APP);
  const request = useAction(async (phone: string) => setSent(await api.post('/v1/otp/request', { phone })));
  const phone = useForm({ phone: '' }, (v) => ({ phone: v.phone.replace(/\D/g, '').replace(/^1/, '').length === 10 ? undefined : t('Enter your 10-digit phone number', 'Escriba su número de 10 dígitos') }), async (v) => { code.setValues({ code: '' }); await request.run(v.phone); });
  const code = useForm({ code: '' }, (v) => ({ code: /^\d{6}$/.test(v.code) ? undefined : t('Enter the 6 numbers from the text', 'Escriba los 6 números del mensaje') }), async (v) => { start(await api.post<Session>('/v1/otp/verify', { phone: phone.values.phone, code: v.code })); go('/me'); });
  if (user) return <Navigate to="/home" replace />;
  return <main className="welcome" id="main"><div className="stack" style={{ gap: '1.5rem' }}><h1>{t('Keep your Medicaid. Count 80 hours.', 'Conserve su Medicaid. Cuente 80 horas.')}</h1>
    <p style={{ fontSize: '1.2rem' }}>{t('Nebraska now asks many adults on Medicaid to show 80 hours of work, school or volunteering in a month. Track them here, keep your proof together, and know your deadline.', 'Nebraska ahora pide a muchos adultos con Medicaid demostrar 80 horas de trabajo, estudio o voluntariado en un mes. Anótelas aquí, guarde sus pruebas y conozca su fecha límite.')}</p>
    {!sent ? <form {...phone.bind} className="stack narrow"><Problem error={request.error} /><Field label={t('Your cell phone number', 'Su número de celular')} hint={t('Use the number you gave your clinic or helper.', 'Use el número que dio a su clínica o ayudante.')} error={phone.errors.phone}><Input type="tel" inputMode="tel" autoComplete="tel-national" value={phone.values.phone} onChange={(v) => phone.set('phone', v)} /></Field><Button type="submit" kind="primary" busy={request.busy}>{t('Text me a code', 'Enviarme un código')}</Button></form>
      : <form {...code.bind} className="stack narrow"><Problem error={code.error} /><p>{t('If this number is enrolled, a code is on its way.', 'Si este número está inscrito, el código va en camino.')}</p>{sent.devCode && <Notice tone="warn" title={t('Test mode', 'Modo de prueba')}>{t('No text was sent. Your code is', 'No se envió ningún mensaje. Su código es')} <b>{sent.devCode}</b></Notice>}
        <Field label={t('6-digit code', 'Código de 6 dígitos')} error={code.errors.code}><Input className="code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code.values.code} onChange={(v) => code.set('code', v.replace(/\D/g, ''))} /></Field><Button type="submit" kind="primary" busy={code.busy}>{t('Sign in', 'Entrar')}</Button><Button kind="quiet" onClick={() => setSent(undefined)}>{t('Use a different number', 'Usar otro número')}</Button></form>}
    <p className="hint">{t('No account yet? Ask your clinic or community organization to add you.', '¿Aún no tiene cuenta? Pida a su clínica u organización comunitaria que lo agregue.')}</p><DemoDoors /></div>
    <figure className="card80" style={{ margin: 0 }}><Punch hours={52.5} /><figcaption>{t('Each box is one hour. Each column is an eight-hour day. Fill ten columns and the month counts.', 'Cada cuadro es una hora. Cada columna es un día de ocho horas. Llene diez columnas y el mes cuenta.')}</figcaption></figure></main>;
}
