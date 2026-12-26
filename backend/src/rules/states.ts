export interface StateRules {
  code: string; name: string; timeZone: string;
  requiredHours: number;
  /** Federal minimum wage x 80 hours, in cents. */
  monthlyIncomeCents: number;
  /** Qualifying months needed between renewals. */
  requiredMonths: number;
  /** A notice counts as received this many days after its date unless the member shows otherwise. */
  presumedReceiptDays: number;
  responseDays: number;
  submit: { label: string; value: string }[];
  /** Points that still need confirmation from the state before launch. */
  unverified: string[];
  sources: string[];
}
const FEDERAL = { requiredHours: 80, monthlyIncomeCents: 725 * 80, presumedReceiptDays: 5, responseDays: 30 };
/** Add a state by adding an entry. The engine reads every threshold from here. */
export const STATES: Record<string, StateRules> = {
  NE: {
    code: 'NE', name: 'Nebraska', timeZone: 'America/Chicago', ...FEDERAL, requiredMonths: 1,
    submit: [{ label: 'iServe Nebraska', value: 'https://iserve.nebraska.gov' }, { label: 'Phone', value: '855-632-7633' }, { label: 'Mail', value: 'Use the return address printed on your notice' }],
    unverified: ['requiredMonths: "at least one qualifying month" comes from DHHS material seen only in search extracts', 'submit: phone number comes from secondary sources'],
    sources: ['https://www.govinfo.gov/content/pkg/FR-2026-06-03/html/2026-11094.htm', 'https://www.congress.gov/119/plaws/publ21/PLAW-119publ21.htm', 'https://governor.nebraska.gov/gov-pillen-dr-oz-announce-nebraska-first-nation-pursue-medicaid-work-requirements', 'https://dhhs.ne.gov/workrequirements'],
  },
};
export const stateRules = (code: string) => { const s = STATES[code]; if (!s) throw new Error(`No rules for state ${code}`); return s; };

/** 42 U.S.C. 1396a(xx)(3) and (9). `sensitive` ones reveal health details, so the UI asks only for the category. */
export const EXEMPTIONS: { code: string; en: string; es: string; sensitive?: boolean; hardship?: boolean }[] = [
  { code: 'tribal', en: 'Member of a Native American tribe, or eligible for Indian Health Service', es: 'Miembro de una tribu indígena o elegible para el Servicio de Salud Indígena' },
  { code: 'caregiver', en: 'Parent or caregiver of a child 13 or younger, or of a person with a disability', es: 'Padre, madre o cuidador de un niño de 13 años o menos, o de una persona con discapacidad' },
  { code: 'veteran', en: 'Veteran with a total disability rating', es: 'Veterano con calificación de discapacidad total' },
  { code: 'medical', en: 'Medically frail or special medical needs', es: 'Condición médica frágil o necesidades médicas especiales', sensitive: true },
  { code: 'pregnancy', en: 'Pregnant or recently gave birth', es: 'Embarazada o parto reciente', sensitive: true },
  { code: 'treatment', en: 'In a drug or alcohol treatment program', es: 'En un programa de tratamiento de drogas o alcohol', sensitive: true },
  { code: 'snap_tanf', en: 'Already meeting SNAP or TANF work rules', es: 'Ya cumple con las reglas de trabajo de SNAP o TANF' },
  { code: 'foster', en: 'Former foster youth under 26', es: 'Exjoven de crianza temporal menor de 26 años' },
  { code: 'incarceration', en: 'In jail or prison, or released in the last 3 months', es: 'En la cárcel o liberado en los últimos 3 meses', sensitive: true },
  { code: 'medicare', en: 'Has Medicare Part A or Part B', es: 'Tiene Medicare Parte A o Parte B' },
  { code: 'hardship', en: 'Short-term hardship, such as a hospital stay or a declared disaster (if the state allows it)', es: 'Dificultad temporal, como hospitalización o desastre declarado (si el estado lo permite)', hardship: true },
];
