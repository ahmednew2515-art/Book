import { TEMPLATES, toWhatsappNumber, type TemplateKind } from '@booking/core';

export interface Outgoing { id: string; to: string; kind: TemplateKind; params: Record<string, string> }
export interface Provider { send(m: Outgoing): Promise<string> }

/** retry = الرسالة أكيد ما اتبعتتش وينفع نعيد. غير كده ما بنعيدش عشان ما تتكررش */
export class SendError extends Error {
  constructor(message: string, public retry: boolean) {
    super(message);
  }
}

/** للتطوير: ما بيبعتش حاجة، وما بيطبعش أرقام */
export const logProvider = (log: (line: string) => void = console.log): Provider => ({
  async send(m) {
    log(`[whatsapp:log] ${m.kind} message=${m.id}`);
    return `log:${m.id}`;
  },
});

export function cloudProvider(cfg: { token: string; phoneNumberId: string; version: string; language: string }, fetcher: typeof fetch = fetch): Provider {
  return {
    async send(m) {
      const t = TEMPLATES[m.kind];
      let r: Response;
      try {
        r = await fetcher(`https://graph.facebook.com/${cfg.version}/${cfg.phoneNumberId}/messages`, {
          method: 'POST',
          signal: AbortSignal.timeout(20_000),
          headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: toWhatsappNumber(m.to),
            type: 'template',
            template: {
              name: t.name,
              language: { code: cfg.language },
              components: [{ type: 'body', parameters: t.vars.map((v) => ({ type: 'text', text: m.params[v] || '-' })) }],
            },
          }),
        });
      } catch {
        throw new SendError('انقطع الاتصال، ومش معروف الرسالة وصلت ولا لأ', false);
      }
      const data = (await r.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
      if (!r.ok) throw new SendError(`${data.error?.code ?? r.status} ${data.error?.message ?? 'رفض من واتساب'}`.slice(0, 300), r.status === 429 || r.status >= 500);
      const id = data.messages?.[0]?.id;
      if (!id) throw new SendError('رد غير متوقع من واتساب', false);
      return id;
    },
  };
}

export function providerFromEnv(env = process.env): Provider {
  if (env.WHATSAPP_PROVIDER !== 'cloud') return logProvider();
  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneNumberId } = env;
  if (!token || !phoneNumberId) throw new Error('WHATSAPP_TOKEN وWHATSAPP_PHONE_NUMBER_ID مطلوبين مع cloud');
  return cloudProvider({ token, phoneNumberId, version: env.WHATSAPP_GRAPH_VERSION || 'v26.0', language: env.WHATSAPP_TEMPLATE_LANGUAGE || 'ar_EG' });
}
