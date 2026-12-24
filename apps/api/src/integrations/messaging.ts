import { env } from '../config/env';

export function followUpMessage(clinicName: string, dueDate: string) {
  return `${clinicName}: a follow-up visit is due on ${dueDate}. Open the secure link from the clinic for details. This message does not include diagnosis or medicines.`;
}

type Delivery = {
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  providerRef?: string;
  error?: string;
};

export async function deliverMessage(input: {
  channel: 'WHATSAPP' | 'SMS';
  to: string;
  body: string;
}): Promise<Delivery> {
  if (!env.ENABLE_REMINDER_DELIVERY) return { status: 'SKIPPED', error: 'Reminder delivery is disabled' };
  if (input.channel === 'WHATSAPP') return sendWhatsApp(input.to, input.body);
  return sendSms(input.to, input.body);
}

async function sendWhatsApp(to: string, body: string): Promise<Delivery> {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID || !env.WHATSAPP_TEMPLATE) {
    return { status: 'SKIPPED', error: 'WhatsApp Business is not configured' };
  }
  const response = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: env.WHATSAPP_TEMPLATE,
        language: { code: 'en' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: body.slice(0, 900) }] }],
      },
    }),
  });
  if (!response.ok) {
    return { status: 'FAILED', error: `WhatsApp returned ${response.status}` };
  }
  const payload = (await response.json().catch(() => null)) as { messages?: Array<{ id?: string }> } | null;
  return { status: 'SENT', providerRef: payload?.messages?.[0]?.id };
}

async function sendSms(to: string, body: string): Promise<Delivery> {
  if (!env.SMS_API_URL?.startsWith('https://') || !env.SMS_API_KEY) {
    return { status: 'SKIPPED', error: 'SMS provider is not configured' };
  }
  const response = await fetch(env.SMS_API_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${env.SMS_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ to, message: body }),
  });
  if (!response.ok) {
    return { status: 'FAILED', error: `SMS provider returned ${response.status}` };
  }
  const payload = (await response.json().catch(() => null)) as { id?: string } | null;
  return { status: 'SENT', providerRef: payload?.id };
}
