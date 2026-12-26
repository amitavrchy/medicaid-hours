import { findDates } from './letters';
/** Figures a payslip photo seems to show. The member confirms them before anything is counted. */
export function readPayslip(text: string) {
  const lines = text.split('\n');
  const pick = (re: RegExp, num: RegExp) => { for (const l of lines) { const m = re.exec(l); if (!m) continue; const n = num.exec(l.slice(m.index + m[0].length)); if (n) return Number(n[1].replace(/,/g, '')); } return null; };
  const hours = pick(/(total\s+)?(hours|hrs|horas)(\s+worked)?/i, /(\d{1,3}(?:\.\d{1,2})?)\b/);
  const gross = pick(/gross(\s+pay|\s+earnings)?|pago\s+bruto/i, /\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})/);
  const dates = findDates(text).sort();
  return { hours: hours !== null && hours > 0 && hours <= 300 ? hours : null, income: gross, periodStart: dates[0] ?? null, periodEnd: dates.length > 1 ? dates[dates.length - 1] : null };
}
