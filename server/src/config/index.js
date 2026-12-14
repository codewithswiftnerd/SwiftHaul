import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_NAME: z.string().default('Bluecrest Admin'),
  ADMIN_PASSWORD: z.string().min(12, 'ADMIN_PASSWORD must be at least 12 characters').optional(),
  // Public https address customers use. Paystack sends customers back to PUBLIC_URL/payment/callback. Defaults to CLIENT_ORIGIN.
  PUBLIC_URL: z.string().url().optional(),
  // Paystack: secret key only on the server. Empty = online payment switched off (customers see a clear message).
  PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_\w+$/, 'PAYSTACK_SECRET_KEY must start with sk_test_ or sk_live_').optional().or(z.literal('')),
  PAYSTACK_BASE_URL: z.string().url().default('https://api.paystack.co'),
  // SMS: "none" (default) logs every message as skipped. "termii" needs all TERMII_* values below.
  SMS_PROVIDER: z.enum(['none', 'termii']).default('none'),
  TERMII_API_KEY: z.string().optional(),
  TERMII_SENDER_ID: z.string().regex(/^[A-Za-z0-9 ]{3,11}$/, 'TERMII_SENDER_ID must be 3-11 letters or digits').optional(),
  TERMII_BASE_URL: z.string().url().optional(),
  TERMII_CHANNEL: z.enum(['dnd', 'generic']).default('dnd'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).default(10000),
}).superRefine((v, ctx) => {
  if (v.SMS_PROVIDER === 'termii') {
    for (const k of ['TERMII_API_KEY', 'TERMII_SENDER_ID', 'TERMII_BASE_URL']) {
      if (!v[k]) ctx.addIssue({ code: 'custom', path: [k], message: `${k} is required when SMS_PROVIDER=termii` });
    }
  }
});

// Empty values (e.g. `ADMIN_EMAIL=` in .env) mean "not set".
const parsed = schema.safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')));
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`Invalid environment configuration (see server/.env.example):\n${lines}`);
  process.exit(1);
}
const e = parsed.data;

export const config = Object.freeze({
  env: e.NODE_ENV,
  isProd: e.NODE_ENV === 'production',
  isTest: e.NODE_ENV === 'test',
  port: e.PORT,
  databaseUrl: e.DATABASE_URL,
  jwtSecret: e.JWT_SECRET,
  jwtExpiresIn: e.JWT_EXPIRES_IN,
  clientOrigin: e.CLIENT_ORIGIN,
  publicUrl: (e.PUBLIC_URL || e.CLIENT_ORIGIN).replace(/\/$/, ''),
  paystack: { secretKey: e.PAYSTACK_SECRET_KEY || null, baseUrl: e.PAYSTACK_BASE_URL.replace(/\/$/, '') },
  sms: { provider: e.SMS_PROVIDER, termii: { apiKey: e.TERMII_API_KEY, senderId: e.TERMII_SENDER_ID, baseUrl: e.TERMII_BASE_URL?.replace(/\/$/, ''), channel: e.TERMII_CHANNEL } },
  shutdownTimeoutMs: e.SHUTDOWN_TIMEOUT_MS,
  bootstrapAdmin: e.ADMIN_EMAIL && e.ADMIN_PASSWORD
    ? { email: e.ADMIN_EMAIL.toLowerCase(), name: e.ADMIN_NAME, password: e.ADMIN_PASSWORD } : null,
});
