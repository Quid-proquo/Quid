/**
 * FE-091: the backend error-code catalog (BE-141), mirrored for the frontend.
 *
 * Source of truth: backend/src/common/errors/error-codes.ts. A unit test reads
 * that file and fails if this list drifts from it, so adding a backend code
 * without a frontend message breaks the build instead of showing raw text.
 */
export const API_ERROR_CODES = [
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "RECORD_NOT_FOUND",
  "VALIDATION_FAILED",
  "INTERNAL_ERROR",
  "UPLOAD_QUOTA_EXCEEDED",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Codes the client produces itself, when no backend body is available. */
export const CLIENT_ERROR_CODES = ["NETWORK_ERROR", "SESSION_EXPIRED", "UNKNOWN"] as const;
export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];

export type AnyApiErrorCode = ApiErrorCode | ClientErrorCode;

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && (API_ERROR_CODES as readonly string[]).includes(value);
}

const STATUS_TO_CODE: Record<number, ApiErrorCode> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  422: "VALIDATION_FAILED",
  429: "RATE_LIMITED",
};

/** Same status → code mapping the backend filter uses. */
export function codeForStatus(status: number): ApiErrorCode {
  if (status >= 500) return "INTERNAL_ERROR";
  return STATUS_TO_CODE[status] ?? "BAD_REQUEST";
}
