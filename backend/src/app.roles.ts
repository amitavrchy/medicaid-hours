export type Role = 'MEMBER' | 'STAFF' | 'ORG_ADMIN' | 'SYSTEM_ADMIN';
/** Members are added by an organization and sign in by phone, so only organizations sign up here. */
export const SELF_SIGNUP_ROLES = { ORG_ADMIN: { needsOrg: true } } as const;
export const ORG_ADMIN_ROLES: Role[] = ['ORG_ADMIN'];
export const ORG_CREATABLE_ROLES: Role[] = ['STAFF', 'ORG_ADMIN'];
/** Days without use after which a person must sign in again. Staff often share a computer, so theirs is half a day. */
export const sessionDays = (r: Role) => (r === 'MEMBER' ? 30 : 0.5);
/** Made-up accounts from prisma/seed.ts that a visitor may open when DEMO is on. */
export const DEMO_ACCOUNTS: { role: Role; email: string; label: string; about: string }[] = [
  { role: 'MEMBER', email: 'member@demo.test', label: 'A member', about: 'Log hours, add papers, see the deadline. English and Spanish' },
  { role: 'ORG_ADMIN', email: 'admin@demo.test', label: 'A clinic admin', about: 'Who may lose coverage, results, team and access log' },
  { role: 'STAFF', email: 'staff@demo.test', label: 'Clinic staff', about: 'The member list and the papers waiting for a check' },
];
