import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { evaluateMonth } from './compliance';
import { EXEMPTIONS, StateRules } from './states';

const T = {
  en: { title: 'Summary of work, school and community hours', prepared: 'Prepared on', name: 'Name', month: 'Month', activity: 'Activity', hours: 'Hours', income: 'Gross income', place: 'Employer or organization', date: 'Date', total: 'Total', meets: 'This month meets the requirement through', short: 'This month does not show the full requirement yet', docs: 'Attached documents', none: 'None', send: 'Ways to send this to the state', sign: 'Signature', signDate: 'Date', foot: 'Prepared by the member with help from a community organization. This is not a state form. Attach it to your answer with your original documents.', attach: 'Attachment', case: 'Case number (write it in by hand)' },
  es: { title: 'Resumen de horas de trabajo, estudio y servicio', prepared: 'Preparado el', name: 'Nombre', month: 'Mes', activity: 'Actividad', hours: 'Horas', income: 'Ingreso bruto', place: 'Empleador u organización', date: 'Fecha', total: 'Total', meets: 'Este mes cumple el requisito por', short: 'Este mes todavía no muestra el requisito completo', docs: 'Documentos adjuntos', none: 'Ninguno', send: 'Formas de enviar esto al estado', sign: 'Firma', signDate: 'Fecha', foot: 'Preparado por el miembro con ayuda de una organización comunitaria. No es un formulario del estado. Adjúntelo a su respuesta con sus documentos originales.', attach: 'Adjunto', case: 'Número de caso (escríbalo a mano)' },
};
const KIND = { en: { work: 'Work', community_service: 'Community service', work_program: 'Work program', education: 'School', income: 'Income' }, es: { work: 'Trabajo', community_service: 'Servicio comunitario', work_program: 'Programa de trabajo', education: 'Escuela', income: 'Ingreso' } } as Record<string, Record<string, string>>;
const ROUTE = { en: { exempt: 'an exemption', half_time_school: 'half-time school', hours: '80 hours of activity', income: 'monthly income', seasonal_income: 'six-month average income (seasonal work)' }, es: { exempt: 'una exención', half_time_school: 'estudios de medio tiempo', hours: '80 horas de actividad', income: 'ingreso mensual', seasonal_income: 'ingreso promedio de seis meses (trabajo de temporada)' } } as Record<string, Record<string, string>>;

export interface PacketInput { language: 'en' | 'es'; name: string; today: string; rules: StateRules; months: { evaluation: ReturnType<typeof evaluateMonth>; entries: { kind: string; date: string; hours: number | null; incomeCents: number | null; creditHours: number | null; halfTime: boolean | null; place: string | null }[] }[]; documents: { name: string; mime: string; data: Buffer }[] }

export async function buildPacket(p: PacketInput): Promise<Buffer> {
  const t = T[p.language], pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const latin = (v: string) => { try { font.encodeText(v); return v; } catch { return v.normalize('NFD').replace(/[^\x20-\x7e]/g, ''); } };
  let page = pdf.addPage([612, 792]), y = 744;
  const line = (s: string, o: { x?: number; size?: number; b?: boolean; gap?: number } = {}) => {
    const size = o.size ?? 10, f = o.b ? bold : font, x = o.x ?? 48; let cur = '';
    const out = (v: string) => { if (y < 60) { page = pdf.addPage([612, 792]); y = 744; } page.drawText(v, { x, y, size, font: f, color: rgb(0.1, 0.1, 0.12) }); y -= size * 1.4; };
    for (const w of latin(s).split(' ')) { const n = cur ? `${cur} ${w}` : w; if (f.widthOfTextAtSize(n, size) > 564 - x) { out(cur); cur = w; } else cur = n; }
    out(cur); y -= o.gap ?? 0;
  };
  const row = (cells: string[], b = false) => { if (y < 60) { page = pdf.addPage([612, 792]); y = 744; } [48, 125, 260, 330, 420].forEach((x, i) => { let v = latin(cells[i] ?? ''); const max = [72, 130, 65, 85, 144][i]; while (v && font.widthOfTextAtSize(v, 9) > max) v = v.slice(0, -1); page.drawText(v, { x, y, size: 9, font: b ? bold : font }); }); y -= 14; };
  const usd = (c: number) => (c / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

  line(t.title, { size: 17, b: true, gap: 4 });
  line(`${t.name}: ${p.name}`, { size: 11 }); line(`${t.case}: ______________________`, { size: 11 }); line(`${t.prepared}: ${p.today}`, { size: 11, gap: 10 });
  for (const m of p.months) {
    const e = m.evaluation;
    line(`${t.month}: ${e.month}`, { size: 13, b: true });
    line(e.route ? `${t.meets} ${ROUTE[p.language][e.route]}.` : `${t.short}.`, { gap: 4 });
    if (e.exemption) line(EXEMPTIONS.find((x) => x.code === e.exemption)?.[p.language] ?? '', { gap: 4 });
    if (m.entries.length) {
      row([t.date, t.activity, t.hours, t.income, t.place], true);
      for (const a of m.entries) row([a.date, KIND[p.language][a.kind], a.hours ? String(a.hours) : a.creditHours ? `${a.creditHours} cr` : a.halfTime ? '1/2+' : '', a.incomeCents ? usd(a.incomeCents) : '', a.place ?? '']);
      row([t.total, '', String(e.hours), e.incomeCents ? usd(e.incomeCents) : ''], true);
    }
    y -= 10;
  }
  line(t.docs, { size: 13, b: true }); if (!p.documents.length) line(t.none); p.documents.forEach((d, i) => line(`${i + 1}. ${d.name}`)); y -= 8;
  line(t.send, { size: 13, b: true }); p.rules.submit.forEach((s) => line(`${s.label}: ${s.value}`)); y -= 26;
  line(`${t.sign}: ______________________________    ${t.signDate}: ______________`, { gap: 10 }); line(t.foot, { size: 8.5 });

  for (const [i, d] of p.documents.entries()) {
    if (d.mime === 'application/pdf') {
      // A damaged or locked PDF is listed but not merged; the member still has the original.
      try { const src = await PDFDocument.load(d.data); (await pdf.copyPages(src, src.getPageIndices().slice(0, 20))).forEach((x) => pdf.addPage(x)); } catch { /* listed above */ }
      continue;
    }
    const img = d.mime === 'image/png' ? await pdf.embedPng(d.data) : await pdf.embedJpg(d.data);
    const pg = pdf.addPage([612, 792]), s = Math.min(516 / img.width, 670 / img.height, 1);
    pg.drawText(latin(`${t.attach} ${i + 1}: ${d.name}`), { x: 48, y: 750, size: 11, font: bold });
    pg.drawImage(img, { x: 48, y: 735 - img.height * s, width: img.width * s, height: img.height * s });
  }
  return Buffer.from(await pdf.save());
}
