'use server';

import { after } from 'next/server';
import { cookies, headers } from 'next/headers';
import { insertLead } from '@/lib/db/queries/leads';
import { sendLeadEvent } from '@/lib/meta/conversions-api';
import { siteConfig } from '@/lib/site-config';
import { gateLeadSchema } from './schemas';

export interface SaveLeadResult {
  ok: boolean;
  /** Mensagem de validação para mostrar no formulário. */
  error?: string;
}

/**
 * Grava o lead do gate do simulador. Pública (o visitante não está logado):
 * valida tudo no servidor e não devolve nada além de ok/erro.
 *
 * Falha de banco vira `ok: false` sem mensagem — o gate segue para o
 * simulador mesmo assim, porque perder o lead é melhor do que barrar o
 * visitante numa página que era só um passo intermediário.
 */
export async function saveGateLead(input: unknown): Promise<SaveLeadResult> {
  const parsed = gateLeadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }

  const { name, phone, cnpj, segment, metaEventId, adConsent, pageUrl } = parsed.data;
  try {
    await insertLead({ name, phone, cnpj: cnpj ?? null, segment, consentAt: new Date() });
    if (adConsent && metaEventId) {
      await scheduleMetaLead({ metaEventId, name, phone, segment, pageUrl }).catch((err) =>
        console.error('[meta-capi] não foi possível agendar o Lead:', err),
      );
    }
    return { ok: true };
  } catch (err) {
    console.error('[leads] falha ao gravar lead do gate:', err);
    return { ok: false };
  }
}

/**
 * Agenda o "Lead" na API de Conversões da Meta para depois da resposta (o
 * visitante não espera a Meta). Só roda com consentimento de publicidade; a
 * URL da página só é aceita se for do próprio site.
 */
async function scheduleMetaLead(lead: {
  metaEventId: string;
  name: string;
  phone: string;
  segment: string;
  pageUrl?: string;
}) {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const forwarded = headerStore.get('x-forwarded-for')?.split(',')[0]?.trim();
  const host = new URL(siteConfig.url).hostname.replace(/^www\./, '');
  const pageUrl =
    lead.pageUrl && new URL(lead.pageUrl).hostname.replace(/^www\./, '') === host
      ? lead.pageUrl
      : undefined;

  const event = {
    eventId: lead.metaEventId,
    name: lead.name,
    phone: lead.phone,
    segment: lead.segment,
    eventSourceUrl: pageUrl,
    clientIp: forwarded || headerStore.get('x-real-ip') || undefined,
    userAgent: headerStore.get('user-agent') ?? undefined,
    fbp: cookieStore.get('_fbp')?.value,
    fbc: cookieStore.get('_fbc')?.value,
  };
  after(() => sendLeadEvent(event));
}
