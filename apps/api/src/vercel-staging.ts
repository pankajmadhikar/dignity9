import { createApp } from './app';
import { env } from './config/env';

if (process.env.VERCEL !== '1' || process.env.DIGNITY_VERCEL_STAGING !== 'true'
  || env.NODE_ENV !== 'production' || env.ENABLE_REMINDER_DELIVERY) {
  throw new Error('This entry point is for Vercel staging with reminder delivery disabled.');
}

export = createApp({ vercelStaging: true });
