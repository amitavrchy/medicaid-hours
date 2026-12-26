import type { PrismaService } from './platform/prisma.service';
/** One price per organization. Members never pay. */
export const PLAN = {
  name: '80 Hours for organizations', unit: 'organization',
  count: async (_db: PrismaService, _orgId: string) => 1,
  /** Members, their reminders and their papers are never stopped. */
  limited: ['POST /v1/team', 'POST /v1/members', 'POST /v1/members/remind'],
  limits: 'Members keep their records and reminders. You can still open and export everything, but not add people or send group texts.',
};
