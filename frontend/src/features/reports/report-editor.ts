import { REPORT_SCHEMA_V1, SEVERITIES, type Severity, type StructuredReport } from "./report-schema";

export const REPORT_DRAFT_PREFIX = "quid_report_draft_v1_";
export const MAX_REPORT_ATTACHMENTS = 10;

export interface ReportDraft {
  title: string;
  severity: Severity;
  stepsToReproduce: string[];
  expected: string;
  actual: string;
  browser: string;
  os: string;
  viewport: string;
  wallet: string;
  linkedTransaction: string;
  attachments: string[];
}

export type ReportFieldErrors = Partial<Record<keyof ReportDraft | `step-${number}`, string>>;

export function createEmptyReportDraft(): ReportDraft {
  return {
    title: "",
    severity: "medium",
    stepsToReproduce: [""],
    expected: "",
    actual: "",
    browser: "",
    os: "",
    viewport: "",
    wallet: "",
    linkedTransaction: "",
    attachments: [],
  };
}

export function detectReportEnvironment(): Pick<ReportDraft, "browser" | "os" | "viewport" | "wallet"> {
  if (typeof window === "undefined") return { browser: "", os: "", viewport: "", wallet: "" };

  const ua = window.navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Microsoft Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Unknown";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/.test(ua)
        ? "iOS"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "Unknown";
  const wallet = "freighter" in window || "freighterApi" in window
    ? "Freighter"
    : "ethereum" in window
      ? "Browser wallet"
      : "";

  return {
    browser,
    os,
    viewport: `${window.innerWidth} × ${window.innerHeight}`,
    wallet,
  };
}

export function validateReportDraft(draft: ReportDraft): ReportFieldErrors {
  const errors: ReportFieldErrors = {};
  const required = (key: keyof ReportDraft, label: string, value: string) => {
    if (!value.trim()) errors[key] = `${label} is required.`;
  };
  const maxLength = (key: keyof ReportDraft, label: string, value: string, limit: number) => {
    if (value.length > limit) errors[key] = `${label} must be ${limit} characters or fewer.`;
  };

  required("title", "Title", draft.title);
  maxLength("title", "Title", draft.title, 200);
  if (!SEVERITIES.includes(draft.severity)) errors.severity = "Choose a valid severity.";

  if (draft.stepsToReproduce.length < 1 || draft.stepsToReproduce.length > 20) {
    errors.stepsToReproduce = "Add between 1 and 20 reproduction steps.";
  }
  draft.stepsToReproduce.forEach((step, index) => {
    if (!step.trim()) errors[`step-${index}`] = "This step is required.";
    else if (step.length > 500) errors[`step-${index}`] = "Steps must be 500 characters or fewer.";
  });

  required("expected", "Expected result", draft.expected);
  maxLength("expected", "Expected result", draft.expected, 2000);
  required("actual", "Actual result", draft.actual);
  maxLength("actual", "Actual result", draft.actual, 2000);

  for (const key of ["browser", "os", "viewport", "wallet"] as const) {
    maxLength(key, key === "os" ? "OS" : key === "viewport" ? "Viewport" : key, draft[key], 200);
  }
  const device = [draft.os.trim(), draft.viewport.trim()].filter(Boolean).join(" · ");
  if (device.length > 200) {
    errors.viewport = "OS and viewport must fit within 200 characters combined.";
  }
  if (draft.linkedTransaction.length > 128) {
    errors.linkedTransaction = "Transaction URL must be 128 characters or fewer.";
  } else if (draft.linkedTransaction.trim()) {
    try {
      const url = new URL(draft.linkedTransaction);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
    } catch {
      errors.linkedTransaction = "Enter a valid http or https transaction URL.";
    }
  }
  if (draft.attachments.length > MAX_REPORT_ATTACHMENTS) {
    errors.attachments = `Attach no more than ${MAX_REPORT_ATTACHMENTS} files.`;
  }
  return errors;
}

export function toStructuredReport(draft: ReportDraft): StructuredReport {
  const device = [draft.os.trim(), draft.viewport.trim()].filter(Boolean).join(" · ");
  return {
    schema: REPORT_SCHEMA_V1,
    title: draft.title.trim(),
    severity: draft.severity,
    stepsToReproduce: draft.stepsToReproduce.map((step) => step.trim()),
    expected: draft.expected.trim(),
    actual: draft.actual.trim(),
    environment: {
      ...(device ? { device } : {}),
      ...(draft.browser.trim() ? { browser: draft.browser.trim() } : {}),
      ...(draft.wallet.trim() ? { wallet: draft.wallet.trim() } : {}),
    },
    attachments: draft.attachments,
    ...(draft.linkedTransaction.trim() ? { linkedTransaction: draft.linkedTransaction.trim() } : {}),
  };
}

function isDraft(value: unknown): value is ReportDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<ReportDraft>;
  return typeof draft.title === "string" &&
    typeof draft.severity === "string" && SEVERITIES.includes(draft.severity as Severity) &&
    Array.isArray(draft.stepsToReproduce) && draft.stepsToReproduce.every((step) => typeof step === "string") &&
    typeof draft.expected === "string" && typeof draft.actual === "string" &&
    typeof draft.browser === "string" && typeof draft.os === "string" &&
    typeof draft.viewport === "string" && typeof draft.wallet === "string" &&
    typeof draft.linkedTransaction === "string" &&
    Array.isArray(draft.attachments) && draft.attachments.every((cid) => typeof cid === "string");
}

export function readReportDraft(storage: Pick<Storage, "getItem">, key: string): ReportDraft | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeReportDraft(
  storage: Pick<Storage, "setItem">,
  key: string,
  draft: ReportDraft,
): boolean {
  try {
    storage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function moveReportStep(steps: string[], index: number, offset: -1 | 1): string[] {
  return reorderReportStep(steps, index, index + offset);
}

export function reorderReportStep(
  steps: string[],
  fromIndex: number,
  toIndex: number,
): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= steps.length ||
    toIndex >= steps.length
  ) {
    return steps;
  }
  const next = [...steps];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
