import { z } from 'zod';
import { isValidCnpj, onlyDigits } from '@/lib/proposals/cnpj';

/** Segmentos do gate do simulador — espelho de GateSegment em components/simulator-gate. */
export const LEAD_SEGMENTS = ['clinicas', 'academias', 'empresas', 'outros', 'parceiro'] as const;
export type LeadSegment = (typeof LEAD_SEGMENTS)[number];

export const LEAD_SEGMENT_LABELS: Record<LeadSegment, string> = {
  clinicas: 'Clínica / laboratório',
  academias: 'Academia / studio',
  empresas: 'Empresa',
  outros: 'Outro formato',
  parceiro: 'Parceiro de vendas',
};

/**
 * O que o gate envia. Telefone e CNPJ chegam formatados e são reduzidos a
 * dígitos; CNPJ é opcional (quem ainda não tem segue pelo WhatsApp), mas se
 * vier precisa ser válido. O consentimento é obrigatório — sem ele não há
 * base para o contato comercial.
 */
export const gateLeadSchema = z.object({
  name: z.string().trim().min(2, 'Informe o seu nome.').max(120),
  phone: z
    .string()
    .transform(onlyDigits)
    .refine((v) => v.length >= 10 && v.length <= 13, 'Informe um WhatsApp com DDD.'),
  cnpj: z
    .string()
    .optional()
    .transform((v) => (v ? onlyDigits(v) : undefined))
    .refine((v) => v === undefined || isValidCnpj(v), 'CNPJ inválido.'),
  segment: z.enum(LEAD_SEGMENTS),
  consent: z.literal(true, { errorMap: () => ({ message: 'Marque a autorização.' }) }),
  /**
   * Medição do Meta Ads. `metaEventId` é o mesmo ID do fbq('track', 'Lead') no
   * navegador (a Meta deduplica os dois envios). `adConsent` diz se o visitante
   * aceitou os cookies de publicidade — sem isso nada vai para a Meta.
   */
  metaEventId: z
    .string()
    .regex(/^[\w-]{8,64}$/)
    .optional()
    .catch(undefined),
  adConsent: z.boolean().optional().catch(undefined),
  pageUrl: z.string().url().max(2000).optional().catch(undefined),
});

export type GateLeadInput = z.infer<typeof gateLeadSchema>;
