import { z } from 'zod';

function hasProtocol(value: string, protocols: string[]) {
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && protocols.includes(url.protocol);
  } catch {
    return false;
  }
}

const origin = z.string().refine((value) => {
  try {
    return hasProtocol(value, ['http:', 'https:']) && new URL(value).origin === value;
  } catch {
    return false;
  }
}, 'Use an HTTP(S) origin without a path or trailing slash');

const vercelStaging = process.env.VERCEL === '1' && process.env.DIGNITY_VERCEL_STAGING === 'true';

const schema = z.object({
  DATABASE_URL: z.string().refine((value) => hasProtocol(value, ['postgresql:', 'postgres:']), 'Use a PostgreSQL URL'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  TRUST_PROXY: z.enum(['loopback', 'none']).default('none'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  REDIS_URL: z.string().refine((value) => hasProtocol(value, ['redis:', 'rediss:']), 'Use a Redis URL').default('redis://127.0.0.1:6379'),
  WEB_ORIGIN: origin.default('http://localhost:5173'),
  PUBLIC_APP_URL: origin.default('http://localhost:5173'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('ap-south-1'),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_ID: z.string().optional(),
  WHATSAPP_TEMPLATE: z.string().optional(),
  SMS_API_URL: z.string().optional(),
  SMS_API_KEY: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  LAB_PAYMENT_PAYEE: z.string().trim().min(1).max(120).optional(),
  LAB_PAYMENT_QR_PNG_BASE64: z.string().max(32_768).regex(/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/).optional(),
  ENABLE_REMINDER_DELIVERY: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
}).superRefine((value, context) => {
  const issue = (key: keyof typeof value, message: string) => context.addIssue({ code: 'custom', path: [key], message });
  if (Boolean(value.LAB_PAYMENT_PAYEE) !== Boolean(value.LAB_PAYMENT_QR_PNG_BASE64)) {
    issue('LAB_PAYMENT_QR_PNG_BASE64', 'Configure the approved lab QR and payee together');
  }
  if (value.STORAGE_DRIVER === 's3') {
    for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
      if (!value[key]?.trim()) issue(key, 'Required for S3');
    }
  }
  if (value.ENABLE_REMINDER_DELIVERY) {
    const whatsapp = value.WHATSAPP_TOKEN && value.WHATSAPP_PHONE_ID && value.WHATSAPP_TEMPLATE;
    const sms = value.SMS_API_KEY && value.SMS_API_URL && hasProtocol(value.SMS_API_URL, ['https:']);
    if (!whatsapp && !sms) issue('ENABLE_REMINDER_DELIVERY', 'Configure at least one complete approved provider');
  }
  if (value.NODE_ENV === 'production') {
    if (!value.WEB_ORIGIN.startsWith('https://') || value.PUBLIC_APP_URL !== value.WEB_ORIGIN) {
      issue('PUBLIC_APP_URL', 'Production requires one matching HTTPS public and web origin');
    }
    if (!process.env.REDIS_URL && !vercelStaging) issue('REDIS_URL', 'Set the production Redis connection explicitly');
    if (!process.env.STORAGE_DRIVER) issue('STORAGE_DRIVER', 'Choose production storage explicitly');
    if (vercelStaging && value.ENABLE_REMINDER_DELIVERY) {
      issue('ENABLE_REMINDER_DELIVERY', 'Vercel staging does not send reminders');
    }
    if (!vercelStaging && (value.TRUST_PROXY !== 'loopback' || !['127.0.0.1', '::1'].includes(value.API_HOST))) {
      issue('TRUST_PROXY', 'Production requires a loopback API and loopback TLS proxy');
    }
    if (value.S3_ENDPOINT && !hasProtocol(value.S3_ENDPOINT, ['https:'])) issue('S3_ENDPOINT', 'Use HTTPS for the S3 endpoint');
  }
});

const configuration = schema.safeParse({
  DATABASE_URL: process.env.DATABASE_URL,
  PORT: process.env.PORT,
  API_HOST: process.env.API_HOST,
  TRUST_PROXY: process.env.TRUST_PROXY,
  NODE_ENV: process.env.NODE_ENV,
  REDIS_URL: process.env.REDIS_URL,
  WEB_ORIGIN: process.env.WEB_ORIGIN,
  PUBLIC_APP_URL: process.env.PUBLIC_APP_URL,
  STORAGE_DRIVER: process.env.STORAGE_DRIVER,
  S3_BUCKET: process.env.S3_BUCKET,
  S3_REGION: process.env.S3_REGION,
  S3_ENDPOINT: process.env.S3_ENDPOINT,
  S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID,
  S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY,
  WHATSAPP_TOKEN: process.env.WHATSAPP_TOKEN,
  WHATSAPP_PHONE_ID: process.env.WHATSAPP_PHONE_ID,
  WHATSAPP_TEMPLATE: process.env.WHATSAPP_TEMPLATE,
  SMS_API_URL: process.env.SMS_API_URL,
  SMS_API_KEY: process.env.SMS_API_KEY,
  SENTRY_DSN: process.env.SENTRY_DSN,
  LAB_PAYMENT_PAYEE: process.env.LAB_PAYMENT_PAYEE,
  LAB_PAYMENT_QR_PNG_BASE64: process.env.LAB_PAYMENT_QR_PNG_BASE64,
  ENABLE_REMINDER_DELIVERY: process.env.ENABLE_REMINDER_DELIVERY,
});

if (!configuration.success) {
  const keys = [...new Set(configuration.error.issues.map((issue) => issue.path.join('.')))];
  throw new Error(`Invalid Dignity API configuration: ${keys.join(', ')}`);
}

export const env = configuration.data;
