import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { day, month } from './kit/format';
import { setTranslator } from './kit/ui';

/** Words from the shared kit and from the API that members can meet. */
const ES: Record<string, string> = {
  'This is a demo. Every person and record in it is made up.': 'Esto es una demostración. Todas las personas y los datos son inventados.', 'About this project': 'Sobre este proyecto (en inglés)',
  'Look around without an account': 'Explore sin una cuenta', 'Open as': 'Abrir como', Open: 'Abrir', 'A member': 'Un miembro', 'A clinic admin': 'Administración de una clínica', 'Clinic staff': 'Personal de una clínica',
  'Log hours, add papers, see the deadline. English and Spanish': 'Anote horas, agregue papeles y vea la fecha límite. Inglés y español', 'Who may lose coverage, results, team and access log': 'Quién puede perder la cobertura, resultados, equipo y registro de acceso', 'The member list and the papers waiting for a check': 'La lista de miembros y los papeles por revisar',
  Close: 'Cerrar', Loading: 'Cargando', Uploading: 'Subiendo', 'Try again': 'Intentar de nuevo',
  'Cannot reach the server. Check your connection and try again.': 'No hay conexión con el servidor. Revise su internet e intente de nuevo.',
  'Too many tries. Wait a minute, then try again.': 'Demasiados intentos. Espere un minuto e intente de nuevo.',
  'The server had a problem. Try again in a moment.': 'El servidor tuvo un problema. Intente de nuevo en un momento.',
  'Something went wrong. Try again.': 'Algo salió mal. Intente de nuevo.',
  'That code is not correct or has expired': 'Ese código no es correcto o ya venció',
  'Enter a 10-digit US phone number': 'Escriba un número de EE. UU. de 10 dígitos',
  'That would be more than 24 hours on one day': 'Serían más de 24 horas en un mismo día',
  'You can only log days that have happened': 'Solo puede anotar días que ya pasaron',
  'The answer-by date must be after the letter date': 'La fecha para responder debe ser posterior a la fecha de la carta',
  'The letter date cannot be in the future': 'La fecha de la carta no puede ser futura',
  'The period between renewals cannot be longer than a year': 'El período entre renovaciones no puede pasar de un año',
  'The renewal date must be after the period starts': 'La fecha de renovación debe ser posterior al inicio del período',
  'Your session has expired': 'Su sesión venció',
};

export type Lang = 'en' | 'es';
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} });
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(() => { const s = localStorage.getItem('lang'); return s === 'es' || s === 'en' ? s : navigator.language?.startsWith('es') ? 'es' : 'en'; });
  const setLang = useCallback((l: Lang) => { localStorage.setItem('lang', l); set(l); }, []);
  // Set while rendering, so children in the same pass already see the right language.
  setTranslator((s) => (lang === 'es' && document.documentElement.dataset.area !== 'staff' ? ES[s] ?? s : s));
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <Ctx.Provider value={useMemo(() => ({ lang, setLang }), [lang, setLang])}>{children}</Ctx.Provider>;
}
/** Both languages sit side by side in the code, so neither can fall behind. */
export function useLang() {
  const { lang, setLang } = useContext(Ctx), locale = lang === 'es' ? 'es-US' : 'en-US';
  return { lang, setLang, t: (en: string, es: string) => (lang === 'es' ? es : en), d: (iso?: string | null) => day(iso, locale), m: (ym: string) => month(ym, locale), hrs: (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 2 }) };
}
/** Staff screens are English only, whatever language the browser last used on this device. */
export const English = ({ children }: { children: ReactNode }) => { useEffect(() => { const h = document.documentElement; h.lang = 'en'; h.dataset.area = 'staff'; return () => { delete h.dataset.area; }; }, []); return <Ctx.Provider value={{ lang: 'en', setLang: () => {} }}>{children}</Ctx.Provider>; };
