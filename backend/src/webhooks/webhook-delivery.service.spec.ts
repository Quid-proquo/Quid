import {
  DEACTIVATE_AFTER_CONSECUTIVE,
  MAX_ATTEMPTS,
  signWebhookPayload,
  verifyWebhookSignature,
  WebhookDeliveryService,
  type DeliveryStore,
  type WebhookDeliveryRecord,
} from './webhook-delivery.service';

describe('webhook signing (BE-086)', () => {
  const secret = 'test_webhook_secret_value';
  const body = '{"type":"mission.funded","id":"evt_1"}';
  const ts = 1_700_000_000;

  it('README test vector: signature verifies', () => {
    const { header, signature } = signWebhookPayload(secret, body, ts);
    expect(header).toBe(`t=${ts},v1=${signature}`);
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    // Freeze time around ts for tolerance window by verifying with same ts path
    const ok = verifyWebhookSignature(secret, body, header, 10 ** 12);
    expect(ok).toBe(true);
  });

  it('rejects tampered body', () => {
    const { header } = signWebhookPayload(secret, body, ts);
    expect(verifyWebhookSignature(secret, body + 'x', header, 10 ** 12)).toBe(
      false,
    );
  });
});

describe('WebhookDeliveryService', () => {
  function memoryStore() {
    const map = new Map<string, WebhookDeliveryRecord>();
    const deactivated: string[] = [];
    const store: DeliveryStore = {
      save(d) {
        map.set(d.id, { ...d });
        return Promise.resolve();
      },
      get(id) {
        return Promise.resolve(map.get(id) ?? null);
      },
      deactivateSubscription(id) {
        deactivated.push(id);
        return Promise.resolve();
      },
    };
    return { store, map, deactivated };
  }

  it('delivers successfully and records success', async () => {
    const { store, map } = memoryStore();
    const fetchImpl = jest.fn(() =>
      Promise.resolve({
        status: 200,
      }),
    ) as unknown as typeof fetch;
    const svc = new WebhookDeliveryService(store, fetchImpl);
    const sub = {
      id: 'sub1',
      url: 'https://example.com/hook',
      secret: 'sec',
      active: true,
      ownerAddress: 'GTEST',
    };
    const d = await svc.deliver(sub, 'evt1', 'mission.funded', { ok: true });
    expect(d.status).toBe('success');
    expect(d.attempts).toBe(1);
    expect(map.get(d.id)?.status).toBe('success');
    expect(fetchImpl).toHaveBeenCalledWith(
      sub.url,
      expect.objectContaining({
        method: 'POST',
        redirect: 'manual',
        headers: expect.objectContaining({
          'Quid-Event-Id': 'evt1',
          'Quid-Event-Type': 'mission.funded',
        }),
      }),
    );
  });

  it('schedules retry on HTTP 500 and marks failed after max attempts', async () => {
    const { store } = memoryStore();
    const fetchImpl = jest.fn(() =>
      Promise.resolve({
        status: 500,
      }),
    ) as unknown as typeof fetch;
    const svc = new WebhookDeliveryService(store, fetchImpl);
    const sub = {
      id: 'sub2',
      url: 'https://example.com/hook',
      secret: 'sec',
      active: true,
      ownerAddress: 'GTEST',
    };
    let d = await svc.deliver(sub, 'evt2', 'x', {});
    expect(d.status).toBe('pending');
    expect(d.nextAttemptAt).toBeDefined();
    for (let i = d.attempts; i < MAX_ATTEMPTS; i++) {
      const { header } = signWebhookPayload(sub.secret, '{}');
      d = await svc.attempt(sub, d, '{}', header);
    }
    expect(d.status).toBe('failed');
    expect(d.attempts).toBe(MAX_ATTEMPTS);
  });

  it('does not follow redirects', async () => {
    const { store } = memoryStore();
    const fetchImpl = jest.fn(() =>
      Promise.resolve({
        status: 302,
      }),
    ) as unknown as typeof fetch;
    const svc = new WebhookDeliveryService(store, fetchImpl);
    const d = await svc.deliver(
      {
        id: 'sub3',
        url: 'https://example.com/hook',
        secret: 'sec',
        active: true,
        ownerAddress: 'G',
      },
      'e',
      't',
      {},
    );
    expect(d.lastError).toMatch(/redirect/);
  });

  it('deactivates after consecutive failure threshold', async () => {
    const { store, deactivated } = memoryStore();
    const fetchImpl = jest.fn(() =>
      Promise.resolve({
        status: 500,
      }),
    ) as unknown as typeof fetch;
    const svc = new WebhookDeliveryService(store, fetchImpl);
    const sub = {
      id: 'sub4',
      url: 'https://example.com/hook',
      secret: 'sec',
      active: true,
      ownerAddress: 'G',
    };
    let d = await svc.deliver(sub, 'evt', 't', {});
    // Force consecutiveFailures up
    while (d.consecutiveFailures < DEACTIVATE_AFTER_CONSECUTIVE) {
      const { header } = signWebhookPayload(sub.secret, '{}');
      d = await svc.attempt(sub, d, '{}', header);
    }
    expect(deactivated).toContain('sub4');
  });
});
