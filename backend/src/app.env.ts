import { z } from 'zod';
import { baseEnv, checkBase, parseEnv } from './platform/env';

export const env = parseEnv(baseEnv.extend({
  SERVICE_NAME: z.string().default('medicaid-hours'),
  PORT: z.coerce.number().int().positive().default(3002),
  /** Monthly price of the plan, in cents. Not a decided price. */
  PLAN_CENTS: z.coerce.number().int().min(50).default(9900),
  /** "simulated" completes checkout without any money and is refused in production, except in a demo. "off" hides billing. */
  PAYMENTS: z.enum(['off', 'simulated', 'stripe']).default('simulated'),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
}).superRefine((e, ctx) => {
  checkBase(e, ctx);
  if (e.NODE_ENV === 'production' && !e.DEMO && e.PAYMENTS === 'simulated') ctx.addIssue({ code: 'custom', path: ['PAYMENTS'], message: 'simulated payments cannot run in production. Use stripe or off' });
  if (e.PAYMENTS === 'stripe') for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'] as const) if (!e[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'required when PAYMENTS=stripe' });
}));
