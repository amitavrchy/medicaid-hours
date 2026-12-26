import { useEffect } from 'react';

const KEY = 'last-use', EVENTS = ['pointerdown', 'keydown', 'scroll'] as const;
export const IDLE_MINUTES = 20;
/** Signs out after a quiet spell, for shared clinic computers. Use in one tab counts for the others. */
export function useIdleSignOut(on: boolean, signOut: () => void) {
  useEffect(() => {
    if (!on) return undefined;
    const used = () => localStorage.setItem(KEY, String(Date.now()));
    const check = () => { if (Date.now() - Number(localStorage.getItem(KEY)) > IDLE_MINUTES * 60_000) signOut(); };
    used();
    EVENTS.forEach((e) => addEventListener(e, used, { passive: true, capture: true }));
    // A sleeping computer runs no timers, so look again as soon as the tab is back.
    document.addEventListener('visibilitychange', check);
    const t = setInterval(check, 15_000);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); EVENTS.forEach((e) => removeEventListener(e, used, { capture: true })); };
  }, [on, signOut]);
}
