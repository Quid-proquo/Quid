import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { API_ERROR_CODES, CLIENT_ERROR_CODES, codeForStatus } from "@/lib/api/error-codes";
import { ApiError, apiErrorFromBody, ensureOk, toApiError } from "@/lib/api/errors";
import { API_ERROR_MESSAGES, getApiErrorMessage, getErrorCode } from "@/lib/errorMap";
import { ApiSessionExpiredError } from "@/lib/api/client";

// Tests run from frontend/ (npm test); the backend lives next to it.
const BACKEND_CATALOG = resolve(process.cwd(), "../backend/src/common/errors/error-codes.ts");

function backendCodes(): string[] {
  const source = readFileSync(BACKEND_CATALOG, "utf8");
  return [...source.matchAll(/^\s*([A-Z_]+):\s*'([A-Z_]+)'/gm)].map((m) => m[2]);
}

describe("FE-091 error code catalog", () => {
  it("mirrors the backend catalog exactly", () => {
    const codes = backendCodes();
    expect(codes.length).toBeGreaterThan(0);
    expect([...API_ERROR_CODES].sort()).toEqual([...codes].sort());
  });

  it("has a user message for every backend code", () => {
    for (const code of backendCodes()) {
      const info = API_ERROR_MESSAGES[code as keyof typeof API_ERROR_MESSAGES];
      expect(info, `missing message for ${code}`).toBeDefined();
      expect(info.title.length).toBeGreaterThan(0);
      expect(info.description.length).toBeGreaterThan(0);
    }
  });

  it("has a message for every client-side code", () => {
    for (const code of CLIENT_ERROR_CODES) expect(API_ERROR_MESSAGES[code]).toBeDefined();
  });

  it("derives codes from status like the backend filter", () => {
    expect(codeForStatus(401)).toBe("UNAUTHORIZED");
    expect(codeForStatus(404)).toBe("NOT_FOUND");
    expect(codeForStatus(503)).toBe("INTERNAL_ERROR");
    expect(codeForStatus(418)).toBe("BAD_REQUEST");
  });
});

describe("FE-091 ApiError parsing", () => {
  it("reads the BE-141 envelope", () => {
    const err = apiErrorFromBody(409, {
      error: { code: "CONFLICT", message: "Resource already exists", requestId: "req-1" },
    });
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("CONFLICT");
    expect(err.requestId).toBe("req-1");
    expect(err.status).toBe(409);
  });

  it("reads the legacy Nest shape and validation arrays", () => {
    const err = apiErrorFromBody(400, { statusCode: 400, message: ["title too long"], error: "Bad Request" });
    expect(err.code).toBe("VALIDATION_FAILED");
    expect(err.details).toEqual(["title too long"]);
  });

  it("falls back to the status code for unknown bodies and codes", () => {
    expect(apiErrorFromBody(404, "<html>").code).toBe("NOT_FOUND");
    expect(apiErrorFromBody(500, { error: { code: "SOMETHING_NEW" } }).code).toBe("INTERNAL_ERROR");
  });

  it("converts a failed Response, using the request id header", async () => {
    const response = new Response(JSON.stringify({ message: "nope" }), {
      status: 403,
      headers: { "content-type": "application/json", "x-request-id": "hdr-9" },
    });
    const err = await toApiError(response);
    expect(err.code).toBe("FORBIDDEN");
    expect(err.requestId).toBe("hdr-9");
  });

  it("ensureOk passes 2xx through and throws otherwise", async () => {
    const ok = new Response("{}", { status: 200 });
    await expect(ensureOk(ok)).resolves.toBe(ok);
    await expect(ensureOk(new Response("", { status: 500 }))).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });
});

describe("FE-091 user-facing messages", () => {
  it("never returns the raw server message", () => {
    const err = new ApiError({ status: 500, code: "INTERNAL_ERROR", message: "TypeError at prisma.ts:42" });
    const info = getApiErrorMessage(err);
    expect(info.description).not.toContain("prisma");
    expect(info.code).toBe("INTERNAL_ERROR");
  });

  it("recognises session expiry and network failures", () => {
    expect(getErrorCode(new ApiSessionExpiredError())).toBe("SESSION_EXPIRED");
    expect(getErrorCode(new TypeError("Failed to fetch"))).toBe("NETWORK_ERROR");
    expect(getErrorCode(new Error("boom"))).toBe("UNKNOWN");
  });
});
