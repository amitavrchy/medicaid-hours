import { isIsoDate } from '../platform/dates';
import type { StateRules } from './states';
import { noticeDeadline } from './compliance';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const iso = (y: number, m: number, d: number) => { const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return isIsoDate(s) ? s : null; };
export function findDates(text: string): string[] {
  const out: { at: number; d: string }[] = []; const add = (at: number, d: string | null) => { if (d) out.push({ at, d }); };
  for (const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/g)) add(m.index, iso(+m[3], +m[1], +m[2]));
  for (const m of text.matchAll(/\b([a-z]+)\.? (\d{1,2}),? (20\d{2})\b/gi)) { const k = MONTHS.findIndex((x) => m[1].length >= 3 && x.startsWith(m[1].toLowerCase())); if (k >= 0) add(m.index, iso(+m[3], k + 1, +m[2])); }
  for (const m of text.matchAll(/\b(\d{1,2}) de ([a-z]+) (?:de|del) (20\d{2})\b/gi)) { const k = MESES.indexOf(m[2].toLowerCase()); if (k >= 0) add(m.index, iso(+m[3], k + 1, +m[1])); }
  return out.sort((a, b) => a.at - b.at).map((x) => x.d);
}

const KINDS = [
  { kind: 'compliance_notice', match: /verification of compliance|notice of non-?compliance|work requirements?.{0,80}action needed|(could|can|did|do|does|were|are) ?not.{0,60}(verify|confirm|show|meet|met).{0,160}(work requirement|80 hours|community engagement)|(work requirement|community engagement).{0,120}(not met|could not|unable to)|aviso de incumplimiento|no (pudimos|pudo).{0,60}(verificar|confirmar).{0,160}(requisitos? de trabajo|80 horas)/is,
    en: 'The state could not confirm that you meet the work rules. Send proof of a month that qualifies, or tell them which exemption applies to you. Your coverage continues while you still have time to answer.',
    es: 'El estado no pudo confirmar que usted cumple con las reglas de trabajo. Envíe prueba de un mes que califique o indique qué exención le corresponde. Su cobertura continúa mientras esté a tiempo de responder.' },
  { kind: 'termination', match: /(coverage|benefits|eligibility).{0,60}(will end|terminat|clos)|fair hearing|su cobertura terminará/is,
    en: 'This letter says your coverage may end. You can ask for a fair hearing, and you can apply again. Call your organization today.',
    es: 'Esta carta dice que su cobertura puede terminar. Puede pedir una audiencia imparcial y puede volver a solicitar. Llame hoy a su organización.' },
  { kind: 'renewal', match: /renewal|redetermination|time to renew|renovación|renovar/i,
    en: 'It is time to renew your coverage. Fill in the form and send it by the date on the letter.', es: 'Es hora de renovar su cobertura. Llene el formulario y envíelo antes de la fecha de la carta.' },
] as const;

/** Dates after words such as "by" or "no later than". The state's own printed date beats our arithmetic. */
export function printedDeadlines(text: string) {
  return [...text.matchAll(/(?:\bby|\bbefore|no later than|deadline|\bdue(?: date)?|respond by|antes del?|a más tardar(?: el)?|fecha límite)\s*:?\s*(?=(.{0,30}))/gi)].map((m) => findDates(m[1])[0]).filter(Boolean).sort();
}

/** Plain-language reading of a state letter. It suggests dates; a person must confirm them against the letter. */
export function explainLetter(text: string, rules: StateRules) {
  const hit = KINDS.find((k) => k.match.test(text));
  const dates = findDates(text);
  const due = printedDeadlines(text);
  const labelled = /(?:notice date|date of notice|mail(?:ed|ing) date|fecha del aviso|(?<!due )\bdate)\s*:?\s*(.{0,30})/i.exec(text);
  // A lone "answer by" date must never be taken for the notice date: that would push the deadline a month too late.
  const noticeDate = (labelled && findDates(labelled[1])[0]) ?? dates.find((d) => !due.includes(d)) ?? null;
  const printedDeadline = due.find((d) => !noticeDate || d > noticeDate) ?? null;
  if (!hit) return { kind: 'unknown', en: 'We could not tell what this letter asks for. Show it to your organization.', es: 'No pudimos identificar lo que pide esta carta. Muéstrela a su organización.', noticeDate, printedDeadline, deadline: null, dates };
  const deadline = hit.kind === 'compliance_notice' && noticeDate ? noticeDeadline(rules, noticeDate) : null;
  return { kind: hit.kind, en: hit.en, es: hit.es, noticeDate, printedDeadline, deadline, dates };
}
