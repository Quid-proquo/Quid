import { createHmac } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';

export type DeliveryStatus = 'pending' | 'success' | 'failed';

export interface WebhookDeliveryRecord {
  id: string;
  subscriptionId: string;
  eventId: string;
  eventType: string;
  status: DeliveryStatus;
  attempts: number;
  lastStatusCode?: number;
  lastError?: string;
  nextAttemptAt?: Date;
  consecutiveFailures: number;
}

export interface SubscriptionTarget {
  id: string;
  url: string;
  secret: string;
  active: boolean;
  ownerAddress: string;
}

/** Retry delays in ms: 1m, 5m, 30m, 2h, 12h */
export const RETRY_SCHEDULE_MS = [
  60_000,
  5 * 60_000,
  30 * 60_000,
  2 * 60 * 60_000,
  12 * 60 * 60_000,
] as const;

export const MAX_ATTEMPTS = 5;
export const DEACTIVATE_AFTER_CONSECUTIVE = 20;
export const DELIVERY_TIMEOUT_MS = 10_000;

/**
 * Sign payload per Quid webhook scheme:
 * Quid-Signature: t=<unix>,v1=<hex hmac_sha256(secret, `${t}.${body}`)>
 */
export function signWebhookPayload(
  secret: string,
  body: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): { header: string; timestamp: number; signature: string } {
  const payload = `${timestampSec}.${body}`;
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return {
    header: `t=${timestampSec},v1=${signature}`,
    timestamp: timestampSec,
    signature,
  };
}

export function verifyWebhookSignature(
  secret: string,
  body: string,
  header: string,
  toleranceSec = 300,
): boolean {
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const [k, v] = p.split('=');
      return [k?.trim(), v?.trim()];
    }),
  );
  const t = Number(parts['t']);
  const v1 = parts['v1'];
  if (!t || !v1) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - t) > toleranceSec) return false;
  const expected = signWebhookPayload(secret, body, t).signature;
  if (expected.length !== v1.length) return false;
  // constant-time compare
  let ok = 0;
  for (let i = 0; i < expected.length; i++) {
    ok |= expected.charCodeAt(i) ^ v1.charCodeAt(i);
  }
  return ok === 0;
}

export interface DeliveryStore {
  save(delivery: WebhookDeliveryRecord): Promise<void>;
  get(id: string): Promise<WebhookDeliveryRecord | null>;
  deactivateSubscription(id: string): Promise<void>;
}

@Injectable()
export class WebhookDeliveryService {
  private readonly logger = new Logger(WebhookDeliveryService.name);

  constructor(
    private readonly store: DeliveryStore,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async deliver(
    sub: SubscriptionTarget,
    eventId: string,
    eventType: string,
    bodyObj: unknown,
  ): Promise<WebhookDeliveryRecord> {
    if (!sub.active) {
      throw new Error('subscription inactive');
    }
    const body = JSON.stringify(bodyObj);
    const { header } = signWebhookPayload(sub.secret, body);
    const delivery: WebhookDeliveryRecord = {
      id: `${sub.id}:${eventId}`,
      subscriptionId: sub.id,
      eventId,
      eventType,
      status: 'pending',
      attempts: 0,
      consecutiveFailures: 0,
    };

    return this.attempt(sub, delivery, body, header);
  }

  async attempt(
    sub: SubscriptionTarget,
    delivery: WebhookDeliveryRecord,
    body: string,
    signatureHeader: string,
  ): Promise<WebhookDeliveryRecord> {
    delivery.attempts += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(sub.url, {
        method: 'POST',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'Quid-Signature': signatureHeader,
          'Quid-Event-Id': delivery.eventId,
          'Quid-Event-Type': delivery.eventType,
        },
        body,
      });
      delivery.lastStatusCode = res.status;
      if (res.status >= 200 && res.status < 300) {
        delivery.status = 'success';
        delivery.consecutiveFailures = 0;
        delivery.nextAttemptAt = undefined;
        delivery.lastError = undefined;
      } else if (res.status >= 300 && res.status < 400) {
        delivery.lastError = `redirect_not_followed:${res.status}`;
        this.scheduleRetryOrFail(delivery, sub);
      } else {
        delivery.lastError = `http_${res.status}`;
        this.scheduleRetryOrFail(delivery, sub);
      }
    } catch (err) {
      delivery.lastError = err instanceof Error ? err.message : String(err);
      this.scheduleRetryOrFail(delivery, sub);
    } finally {
      clearTimeout(timer);
    }
    await this.store.save(delivery);
    return delivery;
  }

  private scheduleRetryOrFail(
    delivery: WebhookDeliveryRecord,
    sub: SubscriptionTarget,
  ): void {
    delivery.consecutiveFailures += 1;
    if (delivery.attempts >= MAX_ATTEMPTS) {
      delivery.status = 'failed';
      delivery.nextAttemptAt = undefined;
    } else {
      delivery.status = 'pending';
      const delay =
        RETRY_SCHEDULE_MS[
          Math.min(delivery.attempts - 1, RETRY_SCHEDULE_MS.length - 1)
        ];
      delivery.nextAttemptAt = new Date(Date.now() + delay);
    }
    if (delivery.consecutiveFailures >= DEACTIVATE_AFTER_CONSECUTIVE) {
      void this.store.deactivateSubscription(sub.id);
      this.logger.warn(
        `Deactivated webhook subscription ${sub.id} after ${delivery.consecutiveFailures} consecutive failures`,
      );
    }
  }
}
