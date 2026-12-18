import { beforeEach, describe, expect, it, vi } from 'vitest';

const { insertLead, sendLeadEvent, after } = vi.hoisted(() => ({
  insertLead: vi.fn(),
  sendLeadEvent: vi.fn(),
  after: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock('@/lib/db/queries/leads', () => ({ insertLead }));
vi.mock('@/lib/meta/conversions-api', () => ({ sendLeadEvent }));
vi.mock('next/server', () => ({ after }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === '_fbp' ? { value: 'fb.1.1.2' } : undefined),
  }),
  headers: async () =>
    new Headers({ 'x-forwarded-for': '200.1.2.3, 10.0.0.1', 'user-agent': 'UA' }),
}));

import { saveGateLead } from './actions';

const base = {
  name: 'Maria Silva',
  phone: '(31) 99999-0000',
  segment: 'clinicas',
  consent: true,
  metaEventId: '0b8f7c1e-1111-4222-8333-944455556666',
  pageUrl: 'https://www.pronttasaude.com.br/academias',
};

beforeEach(() => {
  insertLead.mockReset().mockResolvedValue({ id: '1' });
  sendLeadEvent.mockReset().mockResolvedValue(true);
  after.mockClear();
});

describe('saveGateLead + API de Conversões', () => {
  it('com aceite dos cookies, agenda o Lead com IP, navegador e cookie do pixel', async () => {
    expect(await saveGateLead({ ...base, adConsent: true })).toEqual({ ok: true });
    expect(after).toHaveBeenCalledTimes(1);
    expect(sendLeadEvent).toHaveBeenCalledWith({
      eventId: base.metaEventId,
      name: 'Maria Silva',
      phone: '31999990000',
      segment: 'clinicas',
      eventSourceUrl: base.pageUrl,
      clientIp: '200.1.2.3',
      userAgent: 'UA',
      fbp: 'fb.1.1.2',
      fbc: undefined,
    });
  });

  it('sem aceite dos cookies, grava o lead e não manda nada à Meta', async () => {
    expect(await saveGateLead({ ...base, adConsent: false })).toEqual({ ok: true });
    expect(await saveGateLead({ ...base })).toEqual({ ok: true });
    expect(insertLead).toHaveBeenCalledTimes(2);
    expect(sendLeadEvent).not.toHaveBeenCalled();
  });

  it('ignora URL de página de outro site', async () => {
    await saveGateLead({ ...base, adConsent: true, pageUrl: 'https://exemplo.com/x' });
    expect(sendLeadEvent.mock.calls[0][0].eventSourceUrl).toBeUndefined();
  });

  it('falha do banco não envia o Lead', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    insertLead.mockRejectedValue(new Error('db'));
    expect(await saveGateLead({ ...base, adConsent: true })).toEqual({ ok: false });
    expect(sendLeadEvent).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
