import { describe, expect, it, vi } from 'vitest';
import { deliverMessage, followUpMessage } from '../src/integrations/messaging';
import { env } from '../src/config/env';

describe('follow-up messages', () => {
  it('names the clinic and date without a prescription', () => {
    expect(followUpMessage('Dignity Clinic', '2026-10-27')).toBe(
      'Dignity Clinic: a follow-up visit is due on 2026-10-27. Open the secure link from the clinic for details. This message does not include diagnosis or medicines.',
    );
  });

  it('does not contact a configured provider without explicit delivery enablement', async () => {
    const old = { enabled: env.ENABLE_REMINDER_DELIVERY, url: env.SMS_API_URL, key: env.SMS_API_KEY };
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Provider must not be called'));
    try {
      env.ENABLE_REMINDER_DELIVERY = false;
      env.SMS_API_URL = 'https://provider.invalid/';
      env.SMS_API_KEY = 'fictional-configuration';
      expect((await deliverMessage({ channel: 'SMS', to: '0000000000', body: 'Fictional reminder' })).status).toBe('SKIPPED');
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      env.ENABLE_REMINDER_DELIVERY = old.enabled;
      env.SMS_API_URL = old.url;
      env.SMS_API_KEY = old.key;
      fetch.mockRestore();
    }
  });
});
