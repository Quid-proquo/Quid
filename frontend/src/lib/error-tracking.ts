/**
 * FE-091: optional frontend error tracking (Sentry).
 *
 * Off unless `NEXT_PUBLIC_SENTRY_DSN` is set. The SDK is loaded with a dynamic
 * import, so builds without a DSN ship none of it. Every event passes through
 * `scrubEvent`, which removes wallet addresses, secret keys, emails, JWTs and
 * auth headers before anything leaves the browser.
 */

type Scrubbable = unknown;

const PII_PATTERNS: Array<[RegExp, string]> = [
  // Stellar secret seeds must never leave the browser.
  [/\bS[A-Z2-7]{55}\b/g, "[stellar-secret]"],
  // Public keys identify a person's wallet.
  [/\b[GM][A-Z2-7]{55}\b/g, "[stellar-address]"],
  // JSON web tokens (session tokens).
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]"],
  [/(bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, "$1[token]"],
];

const SENSITIVE_KEYS = /^(authorization|cookie|set-cookie|x-api-key|token|access_?token|refresh_?token|password|secret|seed|email|signedxdr|xdr)$/i;

export function scrubString(value: string): string {
  return PII_PATTERNS.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), value);
}

/** Recursively scrub strings and drop sensitive keys. Depth-limited. */
export function scrubPii<T extends Scrubbable>(value: T, depth = 0): T {
  if (depth > 8) return value;
  if (typeof value === "string") return scrubString(value) as T;
  if (Array.isArray(value)) return value.map((item) => scrubPii(item, depth + 1)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEYS.test(key) ? "[redacted]" : scrubPii(item, depth + 1);
    }
    return out as T;
  }
  return value;
}

interface MinimalEvent {
  user?: unknown;
  request?: { headers?: unknown; cookies?: unknown; data?: unknown; url?: string; query_string?: unknown };
}

/** `beforeSend` hook: strip the user, request secrets, then scrub every string. */
export function scrubEvent<E extends MinimalEvent>(event: E): E {
  const copy: E = { ...event };
  delete copy.user;
  if (copy.request) {
    const { headers: _h, cookies: _c, data: _d, ...rest } = copy.request;
    void _h; void _c; void _d;
    copy.request = rest;
  }
  return scrubPii(copy) as E;
}

interface TrackerLike {
  captureException: (error: unknown, hint?: { extra?: Record<string, unknown> }) => unknown;
}

let trackerPromise: Promise<TrackerLike | null> | null = null;

export function getSentryDsn(): string | undefined {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  return dsn ? dsn : undefined;
}

/** Initialise Sentry once, in the browser, only when a DSN is configured. */
export function initErrorTracking(): Promise<TrackerLike | null> {
  if (trackerPromise) return trackerPromise;
  const dsn = getSentryDsn();
  if (typeof window === "undefined" || !dsn) {
    trackerPromise = Promise.resolve(null);
    return trackerPromise;
  }
  trackerPromise = import("@sentry/browser")
    .then((Sentry) => {
      Sentry.init({
        dsn,
        environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        beforeSend: (event) => scrubEvent(event),
        beforeBreadcrumb: (crumb) => scrubPii(crumb),
      });
      return Sentry as TrackerLike;
    })
    .catch(() => null);
  return trackerPromise;
}

/** Report an error (no-op without a DSN). Never throws. */
export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  void initErrorTracking().then((tracker) => {
    try {
      tracker?.captureException(error, { extra: scrubPii(context) });
    } catch {
      // Tracking must never break the page.
    }
  });
}

/** Test hook. */
export function __resetErrorTrackingForTests(): void {
  trackerPromise = null;
}
