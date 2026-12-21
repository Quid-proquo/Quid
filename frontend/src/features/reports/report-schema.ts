/**
 * FE-059: parse a submission payload into a structured report (BE-110,
 * `quid.report.v1`) or fall back to legacy free text.
 *
 * Parsing is defensive: anything that is not a valid v1 report renders as
 * the original text, so older submissions keep working.
 */

export const REPORT_SCHEMA_V1 = "quid.report.v1";

export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface StructuredReport {
  schema: typeof REPORT_SCHEMA_V1;
  title: string;
  severity: Severity;
  stepsToReproduce: string[];
  expected: string;
  actual: string;
  environment: { device?: string; browser?: string; wallet?: string };
  attachments: string[];
  linkedTransaction?: string;
}

export type ParsedReport =
  | { version: "v1"; report: StructuredReport }
  | { version: "legacy"; text: string };

const isString = (v: unknown): v is string => typeof v === "string";

export function parseReport(payload: string | null | undefined): ParsedReport {
  const text = payload ?? "";
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return { version: "legacy", text };

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return { version: "legacy", text };
  }
  if (typeof data !== "object" || data === null) return { version: "legacy", text };
  const r = data as Record<string, unknown>;

  if (
    r.schema !== REPORT_SCHEMA_V1 ||
    !isString(r.title) ||
    !isString(r.severity) ||
    !(SEVERITIES as readonly string[]).includes(r.severity) ||
    !Array.isArray(r.stepsToReproduce) ||
    !r.stepsToReproduce.every(isString) ||
    !isString(r.expected) ||
    !isString(r.actual)
  ) {
    return { version: "legacy", text };
  }

  const env = typeof r.environment === "object" && r.environment !== null ? (r.environment as Record<string, unknown>) : {};
  const environment: StructuredReport["environment"] = {};
  for (const key of ["device", "browser", "wallet"] as const) {
    if (isString(env[key]) && env[key]) environment[key] = env[key] as string;
  }

  return {
    version: "v1",
    report: {
      schema: REPORT_SCHEMA_V1,
      title: r.title,
      severity: r.severity as Severity,
      stepsToReproduce: r.stepsToReproduce as string[],
      expected: r.expected,
      actual: r.actual,
      environment,
      attachments: Array.isArray(r.attachments) ? r.attachments.filter(isString).slice(0, 10) : [],
      linkedTransaction: isString(r.linkedTransaction) && r.linkedTransaction ? r.linkedTransaction : undefined,
    },
  };
}

/** Short summary for list rows: "[HIGH] Title" or the first legacy line. */
export function summarizeReport(payload: string | null | undefined): { severity?: Severity; text: string } {
  const parsed = parseReport(payload);
  if (parsed.version === "v1") return { severity: parsed.report.severity, text: parsed.report.title };
  return { text: parsed.text.split("\n")[0] ?? "" };
}

// ---- Attachments -----------------------------------------------------------

export const DEFAULT_IPFS_GATEWAY = "https://gateway.pinata.cloud/ipfs/";

export function ipfsGateway(): string {
  const configured = process.env.NEXT_PUBLIC_IPFS_GATEWAY?.trim();
  const base = configured || DEFAULT_IPFS_GATEWAY;
  return base.endsWith("/") ? base : `${base}/`;
}

export type AttachmentKind = "image" | "video" | "file";

export interface Attachment {
  /** The value as stored in the report. */
  source: string;
  url: string;
  kind: AttachmentKind;
  name: string;
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg)$/i;
// CIDv0 (Qm…) or CIDv1 (b…), optionally followed by a path.
const CID_PATH = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})(\/[^\s?#]*)?$/;

/**
 * Turn a stored attachment (`<cid>`, `<cid>/name.ext`, `ipfs://<cid>/…`) into
 * a gateway URL. Anything else is rejected so arbitrary URLs never render.
 */
export function toAttachment(source: string): Attachment | null {
  const value = source.trim().replace(/^ipfs:\/\//i, "");
  const [pathPart, query = ""] = value.split("?");
  if (!CID_PATH.test(pathPart)) return null;

  const params = new URLSearchParams(query);
  const hinted = params.get("type");
  const name = pathPart.includes("/") ? pathPart.slice(pathPart.lastIndexOf("/") + 1) : pathPart.slice(0, 12) + "…";
  const kind: AttachmentKind =
    hinted === "video" || VIDEO_EXT.test(pathPart)
      ? "video"
      : hinted === "image" || IMAGE_EXT.test(pathPart) || !pathPart.includes("/")
        ? "image"
        : "file";

  return { source, url: `${ipfsGateway()}${pathPart}`, kind, name };
}
