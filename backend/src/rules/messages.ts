export type Lang = 'en' | 'es';
const fmt = (d: string, l: Lang) => new Date(`${d}T00:00:00Z`).toLocaleDateString(l === 'es' ? 'es-US' : 'en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
/** Texts can be read on a locked phone, so they never mention Medicaid, health or an exemption. */
export const sms = {
  otp: (l: Lang, code: string) => l === 'es' ? `Su código es ${code}. Vence en 10 minutos. No lo comparta con nadie.` : `Your code is ${code}. It expires in 10 minutes. Do not share it with anyone.`,
  notice: (l: Lang, by: string, days: number) => l === 'es' ? `Horas: debe responder a la carta del estado antes del ${fmt(by, l)} (${days} ${days === 1 ? 'día' : 'días'}). Abra la app para preparar sus papeles. Responda STOP para no recibir mensajes.`
    : `Hours: please answer your state letter by ${fmt(by, l)} (${days} ${days === 1 ? 'day' : 'days'} left). Open the app to prepare your papers. Reply STOP to opt out.`,
  renewal: (l: Lang, by: string, days: number, hours: number) => l === 'es' ? `Horas: su renovación es el ${fmt(by, l)} (${days} ${days === 1 ? 'día' : 'días'}). Le faltan ${hours} horas este mes. Abra la app para ver sus opciones. Responda STOP para no recibir mensajes.`
    : `Hours: your renewal is ${fmt(by, l)} (${days} ${days === 1 ? 'day' : 'days'} left). You are ${hours} hours short this month. Open the app to see your options. Reply STOP to opt out.`,
  stopped: (l: Lang) => l === 'es' ? 'No recibirá más mensajes. Responda START para volver a recibirlos.' : 'You will get no more messages. Reply START to turn them back on.',
  started: (l: Lang) => l === 'es' ? 'Los recordatorios están activados. Responda STOP para detenerlos.' : 'Reminders are on. Reply STOP to turn them off.',
  help: (l: Lang) => l === 'es' ? 'Recordatorios de horas. Llame a su organización para recibir ayuda. Responda STOP para detenerlos.' : 'Hours reminders. Call your organization for help. Reply STOP to turn them off.',
};
