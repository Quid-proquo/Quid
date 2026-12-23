import { codeForStatus, isApiErrorCode, type AnyApiErrorCode } from "@/lib/api/error-codes";
import { HttpError } from "@/lib/api/http-error";

/**
 * FE-091: typed error thrown by the API client for any non-2xx response.
 *
 * `message` is the backend's text, kept for logs only. UI code shows
 * `getApiErrorMessage(error)` instead, so raw server text never reaches users.
 */
export class ApiError extends HttpError {
  readonly code: AnyApiErrorCode;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(init: {
    status: number;
    code: AnyApiErrorCode;
    message?: string;
    requestId?: string;
    details?: unknown;
  }) {
    // Extends HttpError so the query client's retry rules (no retry on 4xx) apply.
    super(init.status, init.message ?? init.code);
    this.name = "ApiError";
    this.code = init.code;
    this.requestId = init.requestId;
    this.details = init.details;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

type UnknownRecord = Record<string, unknown>;
const isRecord = (v: unknown): v is UnknownRecord => typeof v === "object" && v !== null;

/**
 * Build an ApiError from a response body. Understands both backend shapes:
 * - `{ error: { code, message, details?, requestId } }` (ApiExceptionFilter, BE-141)
 * - `{ statusCode, message, error }` (legacy HttpExceptionFilter)
 * Anything else falls back to the status-derived code.
 */
export function apiErrorFromBody(status: number, body: unknown, headerRequestId?: string | null): ApiError {
  let code: AnyApiErrorCode = codeForStatus(status);
  let message: string | undefined;
  let requestId = headerRequestId ?? undefined;
  let details: unknown;

  if (isRecord(body)) {
    const envelope = body.error;
    if (isRecord(envelope)) {
      if (isApiErrorCode(envelope.code)) code = envelope.code;
      if (typeof envelope.message === "string") message = envelope.message;
      if (typeof envelope.requestId === "string" && envelope.requestId) requestId = envelope.requestId;
      details = envelope.details;
    } else {
      if (isApiErrorCode(body.code)) code = body.code;
      if (typeof body.message === "string") message = body.message;
      else if (Array.isArray(body.message)) {
        code = "VALIDATION_FAILED";
        details = body.message;
      }
    }
  }

  return new ApiError({ status, code, message, requestId, details });
}

/** Read a failed Response into an ApiError (never throws while parsing). */
export async function toApiError(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.clone().json();
  } catch {
    body = null;
  }
  return apiErrorFromBody(response.status, body, response.headers.get("x-request-id"));
}

/** Throw an ApiError for any non-2xx response; return it untouched otherwise. */
export async function ensureOk(response: Response): Promise<Response> {
  if (response.ok) return response;
  throw await toApiError(response);
}
