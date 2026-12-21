"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { AttachmentGallery } from "./AttachmentGallery";
import { parseReport, type Severity } from "./report-schema";

export const SEVERITY_STYLES: Record<Severity, string> = {
  critical: "bg-red-600 text-white",
  high: "bg-orange-500 text-black",
  medium: "bg-yellow-300 text-black",
  low: "bg-sky-300 text-black",
  info: "bg-muted text-foreground",
};

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span
      className={cn("inline-block border-2 border-foreground px-2 py-0.5 text-[10px] font-black uppercase tracking-wider", SEVERITY_STYLES[severity], className)}
    >
      {severity}
    </span>
  );
}

const STORAGE_PREFIX = "quid_report_repro_";

function readChecklist(key: string, stepCount: number): boolean[] {
  if (typeof window === "undefined") return Array(stepCount).fill(false);
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (Array.isArray(parsed)) return Array.from({ length: stepCount }, (_, i) => parsed[i] === true);
  } catch {
    // Unreadable preference: start fresh.
  }
  return Array(stepCount).fill(false);
}

/** Reviewer-local reproduction state, kept in localStorage per submission. */
export function useReproductionChecklist(submissionId: string, stepCount: number) {
  const key = `${STORAGE_PREFIX}${submissionId}`;
  const [state, setState] = useState(() => ({ key, checked: readChecklist(key, stepCount) }));
  // Derive fresh state when the submission changes, without an effect.
  const checked =
    state.key === key && state.checked.length === stepCount ? state.checked : readChecklist(key, stepCount);

  const toggle = (index: number) => {
    const next = checked.map((value, i) => (i === index ? !value : value));
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Storage full or blocked: keep the in-memory state.
    }
    setState({ key, checked: next });
  };

  return { checked, toggle };
}

export interface ReportViewerProps {
  submissionId: string;
  /** The submission's text payload: a v1 report (JSON) or legacy text. */
  payload: string | null | undefined;
  /** Shown when the payload is empty (e.g. content only on IPFS). */
  fallbackText?: string;
}

/**
 * FE-059: structured bug report for creators — severity, environment, steps
 * with a per-step "reproduced" checkbox, expected vs actual, attachments.
 * Legacy free-text submissions render as plain text.
 */
export function ReportViewer({ submissionId, payload, fallbackText }: ReportViewerProps) {
  const parsed = parseReport(payload);
  const steps = parsed.version === "v1" ? parsed.report.stepsToReproduce : [];
  const { checked, toggle } = useReproductionChecklist(submissionId, steps.length);

  if (parsed.version === "legacy") {
    const text = parsed.text.trim() || fallbackText || "This submission has no text.";
    return (
      <div className="space-y-2" data-testid="report-legacy">
        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Free-text submission</p>
        <p className="whitespace-pre-wrap break-words text-sm">{text}</p>
      </div>
    );
  }

  const { report } = parsed;
  const reproduced = checked.filter(Boolean).length;
  const env = Object.entries(report.environment) as Array<[string, string]>;

  return (
    <article className="space-y-5" aria-label={`Report: ${report.title}`} data-testid="report-v1">
      <header className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={report.severity} />
        <h3 className="text-base font-bold">{report.title}</h3>
      </header>

      {env.length > 0 && (
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
          {env.map(([label, value]) => (
            <div key={label} className="border-2 border-foreground p-2">
              <dt className="uppercase text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 break-words font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <section aria-labelledby={`steps-${submissionId}`}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 id={`steps-${submissionId}`} className="text-sm font-black uppercase">Steps to reproduce</h4>
          <span className="text-xs text-muted-foreground" data-testid="repro-progress">
            {reproduced}/{steps.length} reproduced
          </span>
        </div>
        <ol className="space-y-2">
          {steps.map((stepText, index) => {
            const id = `repro-${submissionId}-${index}`;
            return (
              <li key={id} className={cn("flex items-start gap-3 border-2 border-foreground p-2 text-sm", checked[index] && "bg-green-100/60")}>
                <input
                  id={id}
                  type="checkbox"
                  checked={checked[index] ?? false}
                  onChange={() => toggle(index)}
                  className="mt-1 size-4 accent-current"
                  aria-label={`Reproduced step ${index + 1}`}
                />
                <label htmlFor={id} className="flex-1 break-words">
                  <span className="mr-1 font-bold">{index + 1}.</span>
                  {stepText}
                </label>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="border-2 border-green-700 bg-green-50 p-3">
          <h4 className="text-xs font-black uppercase text-green-800">Expected</h4>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-black">{report.expected}</p>
        </div>
        <div className="border-2 border-red-700 bg-red-50 p-3">
          <h4 className="text-xs font-black uppercase text-red-800">Actual</h4>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-black">{report.actual}</p>
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-sm font-black uppercase">Attachments</h4>
        <AttachmentGallery attachments={report.attachments} />
      </section>

      {report.linkedTransaction && (
        <p className="break-all text-xs text-muted-foreground">
          Linked transaction: <code>{report.linkedTransaction}</code>
        </p>
      )}
    </article>
  );
}
