import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  buildLeadEvent,
  normalizePhoneForMeta,
  sendLeadEvent,
  splitNameForMeta,
} from './conversions-api';
import { META_CAPI_ACCESS_TOKEN } from './capi-token';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

const lead = {
  eventId: '0b8f7c1e-1111-4222-8333-944455556666',
  name: 'Maria  da Silva-Souza',
  phone: '31999990000',
  segment: 'clinicas',
  eventSourceUrl: 'https://www.pronttasaude.com.br/',
  clientIp: '200.1.2.3',
  userAgent: 'Mozilla/5.0',
  fbp: 'fb.1.1700000000000.123',
  eventTime: 1797000000,
};

describe('normalização para a Meta', () => {
  it('telefone ganha o 55 e não duplica quem já tem', () => {
    expect(normalizePhoneForMeta('31999990000')).toBe('5531999990000');
    expect(normalizePhoneForMeta('5531999990000')).toBe('5531999990000');
    expect(normalizePhoneForMeta('(31) 3333-4444')).toBe('553133334444');
  });

  it('nome vira primeiro e último, minúsculo e sem pontuação', () => {
    expect(splitNameForMeta('Maria  da Silva-Souza')).toEqual({ fn: 'maria', ln: 'silvasouza' });
    expect(splitNameForMeta("Jean-Luc D'Ávila")).toEqual({ fn: 'jeanluc', ln: 'dávila' });
    expect(splitNameForMeta('José')).toEqual({ fn: 'josé', ln: undefined });
  });
});

describe('buildLeadEvent', () => {
  it('monta o Lead com dados pessoais em SHA-256 e o mesmo event_id do pixel', () => {
    const event = buildLeadEvent(lead);
    expect(event).toMatchObject({
      event_name: 'Lead',
      event_time: 1797000000,
      event_id: lead.eventId,
      action_source: 'website',
      event_source_url: lead.eventSourceUrl,
      custom_data: { content_category: 'clinicas' },
    });
    expect(event.user_data).toEqual({
      ph: [sha('5531999990000')],
      fn: [sha('maria')],
      ln: [sha('silvasouza')],
      country: [sha('br')],
      client_ip_address: '200.1.2.3',
      client_user_agent: 'Mozilla/5.0',
      fbp: 'fb.1.1700000000000.123',
    });
    expect(JSON.stringify(event)).not.toContain('31999990000');
  });
});

describe('sendLeadEvent', () => {
  it('não envia nada sem token', async () => {
    const fetchImpl = vi.fn();
    expect(await sendLeadEvent(lead, { token: '', fetchImpl })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('o token do repositório está vazio enquanto o repositório for público', () => {
    expect(META_CAPI_ACCESS_TOKEN).toBe('');
  });

  it('faz POST no endpoint de eventos do pixel', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{"events_received":1}'));
    expect(await sendLeadEvent(lead, { token: 'tok', pixelId: '123', fetchImpl })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v27.0/123/events');
    const body = JSON.parse(init.body);
    expect(body.access_token).toBe('tok');
    expect(body.data[0].event_id).toBe(lead.eventId);
  });

  it('falha da Meta vira log, não exceção', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn().mockResolvedValue(new Response('bad', { status: 400 }));
    expect(await sendLeadEvent(lead, { token: 'tok', pixelId: '123', fetchImpl })).toBe(false);
    fetchImpl.mockRejectedValue(new Error('rede'));
    expect(await sendLeadEvent(lead, { token: 'tok', pixelId: '123', fetchImpl })).toBe(false);
    spy.mockRestore();
  });
});
