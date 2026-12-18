import 'server-only';
import { createHash } from 'node:crypto';
import { siteConfig } from '@/lib/site-config';
import { META_CAPI_ACCESS_TOKEN } from './capi-token';

/** Versão da Graph API (v27.0, nov/2026). Cada versão vale ~2 anos. */
const GRAPH_API_VERSION = 'v27.0';

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Telefone no formato que a Meta pede antes do hash: só dígitos, com código do
 * país. Os leads guardam DDD + número; quem digitou o 55 já vem com ele.
 */
export function normalizePhoneForMeta(digits: string): string {
  const only = digits.replace(/\D/g, '').replace(/^0+/, '');
  return only.startsWith('55') && only.length >= 12 ? only : `55${only}`;
}

/** Nome em minúsculas, sem pontuação (removida, não vira espaço), dividido em primeiro e último. */
export function splitNameForMeta(name: string): { fn?: string; ln?: string } {
  const parts = name
    .toLocaleLowerCase('pt-BR')
    .replace(/[^\p{L}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return {};
  return { fn: parts[0], ln: parts.length > 1 ? parts[parts.length - 1] : undefined };
}

export interface LeadEventInput {
  /** Mesmo ID usado no fbq('track', 'Lead') do navegador — a Meta deduplica. */
  eventId: string;
  name: string;
  /** Dígitos do lead (DDD + número). */
  phone: string;
  segment: string;
  eventSourceUrl?: string;
  clientIp?: string;
  userAgent?: string;
  /** Cookies _fbp / _fbc do pixel. */
  fbp?: string;
  fbc?: string;
  /** Em segundos; padrão agora. */
  eventTime?: number;
}

/** Monta o evento "Lead" no formato da API de Conversões (dados pessoais em SHA-256). */
export function buildLeadEvent(input: LeadEventInput) {
  const { fn, ln } = splitNameForMeta(input.name);
  const userData: Record<string, string | string[]> = {
    ph: [sha256(normalizePhoneForMeta(input.phone))],
    country: [sha256('br')],
  };
  if (fn) userData.fn = [sha256(fn)];
  if (ln) userData.ln = [sha256(ln)];
  if (input.clientIp) userData.client_ip_address = input.clientIp;
  if (input.userAgent) userData.client_user_agent = input.userAgent;
  if (input.fbp) userData.fbp = input.fbp;
  if (input.fbc) userData.fbc = input.fbc;

  return {
    event_name: 'Lead',
    event_time: input.eventTime ?? Math.floor(Date.now() / 1000),
    event_id: input.eventId,
    action_source: 'website',
    event_source_url: input.eventSourceUrl ?? siteConfig.url,
    user_data: userData,
    custom_data: { content_category: input.segment },
  };
}

/**
 * Envia o "Lead" pela API de Conversões. Sem token configurado não faz nada.
 * Nunca lança: falha vira log, porque o lead já está salvo no banco.
 */
export async function sendLeadEvent(
  input: LeadEventInput,
  options: { token?: string; pixelId?: string; fetchImpl?: typeof fetch } = {},
): Promise<boolean> {
  const token = options.token ?? META_CAPI_ACCESS_TOKEN;
  const pixelId = options.pixelId ?? siteConfig.analytics.metaPixelId;
  if (!token || !pixelId) return false;

  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${pixelId}/events`;
  try {
    const res = await (options.fetchImpl ?? fetch)(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [buildLeadEvent(input)], access_token: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error('[meta-capi] envio do Lead falhou:', res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('[meta-capi] envio do Lead falhou:', err);
    return false;
  }
}
