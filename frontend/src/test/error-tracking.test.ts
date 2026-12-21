import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetErrorTrackingForTests,
  getSentryDsn,
  initErrorTracking,
  scrubEvent,
  scrubPii,
  scrubString,
} from "@/lib/error-tracking";

const ADDRESS = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const SECRET = "SBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

describe("FE-091 PII scrubbing", () => {
  it("removes wallet addresses, secret seeds, emails and tokens", () => {
    const text = `wallet ${ADDRESS} seed ${SECRET} mail a.b@example.com auth Bearer abc.def jwt eyJhbGciOi.eyJzdWIi.sig`;
    const out = scrubString(text);
    expect(out).not.toContain(ADDRESS);
    expect(out).not.toContain(SECRET);
    expect(out).not.toContain("a.b@example.com");
    expect(out).not.toContain("abc.def");
    expect(out).toContain("[stellar-address]");
    expect(out).toContain("[stellar-secret]");
    expect(out).toContain("[jwt]");
  });

  it("redacts sensitive keys recursively", () => {
    const out = scrubPii({ headers: { Authorization: "Bearer x" }, nested: [{ email: "x@y.io", note: ADDRESS }] });
    expect(out).toEqual({ headers: { Authorization: "[redacted]" }, nested: [{ email: "[redacted]", note: "[stellar-address]" }] });
  });

  it("drops the user and request secrets from events", () => {
    const event = scrubEvent({
      user: { id: ADDRESS, ip_address: "1.2.3.4" },
      request: { url: `https://quid.app/passport/${ADDRESS}`, headers: { cookie: "s=1" }, data: "{}" },
      message: `failed for ${ADDRESS}`,
    });
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: "https://quid.app/passport/[stellar-address]" });
    expect(event.message).toBe("failed for [stellar-address]");
  });
});

describe("FE-091 Sentry is optional", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    __resetErrorTrackingForTests();
  });

  it("stays off without a DSN", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    expect(getSentryDsn()).toBeUndefined();
    await expect(initErrorTracking()).resolves.toBeNull();
  });

  it("reads the DSN when set", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", " https://key@o1.ingest.sentry.io/1 ");
    expect(getSentryDsn()).toBe("https://key@o1.ingest.sentry.io/1");
  });
});
