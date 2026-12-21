"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { uploadFeedbackToIpfs } from "@/lib/upload-api";
import { submitFeedbackToContract, SubmissionReceipt } from "@/lib/soroban-client";
import { useWallet } from "@/context/WalletProvider";
import ProofFileUpload from "@/components/hunter/ProofFileUpload";
import { toast } from "@/context/ToastContext";
import { parseQuidError } from "@/lib/errorMap";
import { invalidateAfterSubmit, useQueryClient } from "@/lib/query/missions";
import { ReproductionStepsEditor } from "@/components/hunter/ReproductionStepsEditor";
import {
  createEmptyReportDraft,
  detectReportEnvironment,
  MAX_REPORT_ATTACHMENTS,
  readReportDraft,
  REPORT_DRAFT_PREFIX,
  toStructuredReport,
  validateReportDraft,
  writeReportDraft,
  type ReportDraft,
  type ReportFieldErrors,
} from "@/features/reports/report-editor";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";

interface SubmitFeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  mission: {
    id: string | number;
    title: string;
    brand: string;
    reward: string;
  };
  onSuccess?: (receipt: SubmissionReceipt) => void;
}

type SubmissionStep = "form" | "uploading_ipfs" | "signing_chain" | "success" | "error";

function loadDraftSafely(key: string): ReportDraft | null {
  try {
    return typeof window === "undefined" ? null : readReportDraft(window.localStorage, key);
  } catch {
    return null;
  }
}

function saveDraftSafely(key: string, draft: ReportDraft): void {
  try {
    if (typeof window !== "undefined") writeReportDraft(window.localStorage, key, draft);
  } catch {
    // Access to localStorage itself can be blocked by browser privacy settings.
  }
}

export default function SubmitFeedbackModal({
  isOpen,
  onClose,
  mission,
  onSuccess,
}: SubmitFeedbackModalProps) {
  const { connected, publicKey, connect } = useWallet();
  const queryClient = useQueryClient();

  const draftKey = `${REPORT_DRAFT_PREFIX}${mission.id}`;
  const [reportDraft, setReportDraft] = useState<ReportDraft>(createEmptyReportDraft);
  const [fieldErrors, setFieldErrors] = useState<ReportFieldErrors>({});
  const [attachmentSlots, setAttachmentSlots] = useState([0]);
  const nextAttachmentSlot = useRef(1);
  const [sentiment, setSentiment] = useState(5);
  const [step, setStep] = useState<SubmissionStep>("form");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);
  const [uploadedCid, setUploadedCid] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  const titleId = useId();
  const descriptionId = useId();
  const proofLabelId = useId();
  const ratingId = useId();
  const errorId = useId();
  const draftReadyKey = useRef<string | null>(null);
  const skipDraftSave = useRef(false);

  function updateReportDraft<K extends keyof ReportDraft>(field: K, value: ReportDraft[K]) {
    setReportDraft((current) => ({ ...current, [field]: value }));
    setErrorMessage(null);
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      if (field === "stepsToReproduce") {
        Object.keys(next).filter((key) => key.startsWith("step-")).forEach((key) => delete next[key as keyof ReportDraft]);
      }
      return next;
    });
  }

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (draftReadyKey.current === draftKey) return;
    const empty = { ...createEmptyReportDraft(), ...detectReportEnvironment() };
    const draft = loadDraftSafely(draftKey);
    skipDraftSave.current = true;
    setReportDraft(draft ?? empty);
    setFieldErrors({});
    setAttachmentSlots([0]);
    nextAttachmentSlot.current = 1;
    draftReadyKey.current = draftKey;
  }, [draftKey]);

  useEffect(() => {
    if (draftReadyKey.current !== draftKey) return;
    if (skipDraftSave.current) {
      skipDraftSave.current = false;
      return;
    }
    saveDraftSafely(draftKey, reportDraft);
  }, [draftKey, reportDraft]);

  const getFocusableElements = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return [] as HTMLElement[];

    return Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, object, embed, [contenteditable="true"], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(
      (element) =>
        element.getAttribute("aria-hidden") !== "true" && element.getClientRects().length > 0,
    );
  }, []);

  const resetState = useCallback(() => {
    setStep("form");
    setErrorMessage(null);
    setReceipt(null);
    setUploadedCid(null);
    onCloseRef.current();
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const panel = panelRef.current;
    const focusableElements = getFocusableElements();
    const initialFocusElement =
      panel?.querySelector<HTMLElement>("[data-autofocus]") ?? focusableElements[0] ?? panel;
    initialFocusElement?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        resetState();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        panelRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;

      if (!panelRef.current?.contains(activeElement) || activeElement === panelRef.current) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }

      if (event.shiftKey && activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const previouslyFocused = previouslyFocusedRef.current;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
      previouslyFocusedRef.current = null;
    };
  }, [getFocusableElements, isOpen, resetState]);

  useEffect(() => {
    if (!isOpen || !panelRef.current || panelRef.current.contains(document.activeElement)) return;

    const stepFocusElement = panelRef.current.querySelector<HTMLElement>(
      "[data-step-focus], [data-autofocus]",
    );
    (stepFocusElement ?? panelRef.current).focus();
  }, [isOpen, step]);

  if (!isOpen) return null;

  const statusMessage =
    step === "uploading_ipfs"
      ? "Step 1 of 2: uploading feedback and proof to IPFS."
      : step === "signing_chain"
        ? "Step 2 of 2: submitting the transaction to Soroban. Approve the transaction in Freighter."
        : step === "success"
          ? "Feedback submitted successfully."
          : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors = validateReportDraft(reportDraft);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorMessage("Please correct the highlighted fields before submitting.");
      return;
    }

    const report = toStructuredReport(reportDraft);
    if (!connected || !publicKey) {
      try {
        await connect();
      } catch {
        setErrorMessage("Wallet connection required to submit on-chain.");
        return;
      }
    }

    setErrorMessage(null);

    // Step 1: Upload to IPFS via Backend API
    setStep("uploading_ipfs");
    toast.loading("Uploading feedback & proof to IPFS...", {
      id: "feedback-submit",
      title: "Step 1 of 2",
    });

    let cid = "";
    try {
      // Map string IDs to numeric/u64 mission ID
      const numericMissionId =
        typeof mission.id === "number"
          ? mission.id
          : parseInt(mission.id.replace(/\D/g, "") || "1", 10);

      const uploadResult = await uploadFeedbackToIpfs({
        missionId: numericMissionId,
        hunterAddress: publicKey!,
        report,
        proofUrl: report.linkedTransaction ?? (report.attachments[0] ? `ipfs://${report.attachments[0]}` : undefined),
        sentiment: sentiment / 5,
        metadata: {
          missionTitle: mission.title,
          missionBrand: mission.brand,
          reward: mission.reward,
          reportSchema: report.schema,
        },
      });

      cid = uploadResult.cid;
      setUploadedCid(cid);
    } catch (uploadErr: unknown) {
      const msg = uploadErr instanceof Error ? uploadErr.message : "Failed to upload feedback to IPFS";
      setErrorMessage(`Upload Blocked: ${msg}. Smart contract was NOT invoked.`);
      setStep("error");
      toast.error("Upload Blocked", {
        id: "feedback-submit",
        description: `${msg}. Smart contract was not invoked.`,
      });
      return; // Upload failure BLOCKS chain call
    }

    // Step 2: Invoke submit_feedback on Soroban smart contract with CID
    setStep("signing_chain");
    toast.loading("Submitting transaction to Stellar Soroban...", {
      id: "feedback-submit",
      title: "Step 2 of 2",
      description: "Please approve the transaction in Freighter wallet",
    });

    try {
      const numericMissionId =
        typeof mission.id === "number"
          ? mission.id
          : parseInt(mission.id.replace(/\D/g, "") || "1", 10);

      const txReceipt = await submitFeedbackToContract({
        missionId: numericMissionId,
        hunterAddress: publicKey!,
        ipfsCid: cid,
        stakeAmount: BigInt(10000000), // 1 XLM refundable stake
      });

      setReceipt(txReceipt);
      setStep("success");
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Draft storage may be disabled or unavailable.
      }
      toast.success("Feedback submitted on-chain!", {
        id: "feedback-submit",
        description: `Tx: ${txReceipt.txHash.slice(0, 18)}... (1 XLM stake locked)`,
      });
      // FE-085: the hunter's submission list and mission counts changed.
      void invalidateAfterSubmit(queryClient, String(mission.id));
      onSuccess?.(txReceipt);
    } catch (chainErr: unknown) {
      const quidErr = parseQuidError(chainErr);
      const msg =
        quidErr.title !== "Transaction failed"
          ? quidErr.title
          : chainErr instanceof Error
            ? chainErr.message
            : "Soroban transaction failed";
      setErrorMessage(`Smart Contract Error: ${msg}`);
      setStep("error");
      toast.error(msg, {
        id: "feedback-submit",
        description: quidErr.description,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto border border-white/15 bg-card p-6 text-foreground shadow-2xl md:p-8"
      >
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {statusMessage}
        </div>
        {/* Header */}
        <div className="flex items-start justify-between border-b border-foreground/30 pb-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Submit Feedback & Proof
            </span>
            <h2 id={titleId} className="mt-1 text-xl font-bold text-foreground">
              {mission.title}
            </h2>
            <p id={descriptionId} className="text-sm text-muted-foreground">
              Reward: <span className="font-semibold text-foreground">{mission.reward}</span> • {mission.brand}
            </p>
          </div>
          <button
            type="button"
            onClick={resetState}
            aria-label="Close submit feedback dialog"
            className=" p-1 text-muted-foreground hover:bg-white/10 hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="mt-5">
          {step === "form" && (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="report-title" className="block text-sm font-medium text-foreground">
                  Report title <span className="text-red-400">*</span>
                </label>
                <input
                  id="report-title"
                  value={reportDraft.title}
                  maxLength={200}
                  onChange={(event) => updateReportDraft("title", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={fieldErrors.title ? "report-title-error" : undefined}
                  data-autofocus
                  className="mt-1 w-full border border-white/15 bg-white/[0.04] p-3 text-sm focus:border-brutal-violet focus:outline-none"
                />
                {fieldErrors.title && <p id="report-title-error" className="mt-1 text-xs text-red-300">{fieldErrors.title}</p>}
              </div>

              <div>
                <label htmlFor="report-severity" className="block text-sm font-medium text-foreground">Severity *</label>
                <select
                  id="report-severity"
                  value={reportDraft.severity}
                  onChange={(event) => updateReportDraft("severity", event.target.value as ReportDraft["severity"])}
                  className="mt-1 w-full border border-white/15 bg-card p-3 text-sm"
                >
                  {["critical", "high", "medium", "low", "info"].map((severity) => (
                    <option key={severity} value={severity}>{severity}</option>
                  ))}
                </select>
              </div>

              <ReproductionStepsEditor
                steps={reportDraft.stepsToReproduce}
                onChange={(stepsToReproduce) => updateReportDraft("stepsToReproduce", stepsToReproduce)}
                errors={fieldErrors}
              />

              {([
                ["expected", "Expected result", 2000],
                ["actual", "Actual result", 2000],
              ] as const).map(([field, label, maxLength]) => (
                <div key={field}>
                  <label htmlFor={`report-${field}`} className="block text-sm font-medium text-foreground">
                    {label} <span className="text-red-400">*</span>
                  </label>
                  <textarea
                    id={`report-${field}`}
                    rows={3}
                    maxLength={maxLength}
                    value={reportDraft[field]}
                    onChange={(event) => updateReportDraft(field, event.target.value)}
                    aria-invalid={Boolean(fieldErrors[field])}
                    aria-describedby={fieldErrors[field] ? `report-${field}-error` : undefined}
                    className="mt-1 w-full border border-white/15 bg-white/[0.04] p-3 text-sm focus:border-brutal-violet focus:outline-none"
                  />
                  {fieldErrors[field] && <p id={`report-${field}-error`} className="mt-1 text-xs text-red-300">{fieldErrors[field]}</p>}
                </div>
              ))}

              <fieldset className="space-y-3">
                <legend className="text-sm font-medium text-foreground">Environment (editable)</legend>
                <p className="text-xs text-muted-foreground">Auto-detected from this browser; review before sharing.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {([
                    ["browser", "Browser"],
                    ["os", "Operating system"],
                    ["viewport", "Viewport"],
                    ["wallet", "Wallet kind"],
                  ] as const).map(([field, label]) => (
                    <div key={field}>
                      <label htmlFor={`report-${field}`} className="block text-xs font-medium">{label}</label>
                      <input
                        id={`report-${field}`}
                        maxLength={200}
                        value={reportDraft[field]}
                        onChange={(event) => updateReportDraft(field, event.target.value)}
                        aria-invalid={Boolean(fieldErrors[field])}
                        aria-describedby={fieldErrors[field] ? `report-${field}-error` : undefined}
                        className="mt-1 w-full border border-white/15 bg-white/[0.04] p-2 text-sm"
                      />
                      {fieldErrors[field] && <p id={`report-${field}-error`} className="mt-1 text-xs text-red-300">{fieldErrors[field]}</p>}
                    </div>
                  ))}
                </div>
              </fieldset>

              <div>
                <label htmlFor="report-transaction" className="block text-sm font-medium text-foreground">
                  Transaction URL (optional)
                </label>
                <input
                  id="report-transaction"
                  type="url"
                  maxLength={128}
                  value={reportDraft.linkedTransaction}
                  onChange={(event) => updateReportDraft("linkedTransaction", event.target.value)}
                  aria-invalid={Boolean(fieldErrors.linkedTransaction)}
                  aria-describedby={fieldErrors.linkedTransaction ? "report-transaction-error" : undefined}
                  className="mt-1 w-full border border-white/15 bg-white/[0.04] p-3 text-sm"
                />
                {fieldErrors.linkedTransaction && <p id="report-transaction-error" className="mt-1 text-xs text-red-300">{fieldErrors.linkedTransaction}</p>}
              </div>

              <div role="group" aria-labelledby={proofLabelId}>
                <span id={proofLabelId} className="block text-sm font-medium text-white/90">Attachments (optional)</span>
                <p className="mb-2 text-xs text-white/50">Attach up to {MAX_REPORT_ATTACHMENTS} screenshots, videos, or PDFs.</p>
                {reportDraft.attachments.length > 0 && (
                  <ul aria-label="Pinned report attachments" className="mb-3 space-y-1">
                    {reportDraft.attachments.map((cid, index) => (
                      <li key={`${cid}-${index}`} className="flex items-center gap-2 text-xs">
                        <code className="min-w-0 flex-1 truncate">{cid}</code>
                        <button
                          type="button"
                          aria-label={`Remove pinned attachment ${index + 1}`}
                          onClick={() => {
                            setReportDraft((current) => ({
                              ...current,
                              attachments: current.attachments.filter((attachment) => attachment !== cid),
                            }));
                            const firstSlot = nextAttachmentSlot.current;
                            nextAttachmentSlot.current += attachmentSlots.length;
                            setAttachmentSlots(
                              Array.from({ length: attachmentSlots.length }, (_, slot) => firstSlot + slot),
                            );
                          }}
                          className="border border-white/20 px-2 py-1"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="space-y-3">
                  {attachmentSlots.map((slot) => (
                    <ProofFileUpload
                      key={slot}
                      hunterAddress={publicKey}
                      onUploadComplete={(cid) => setReportDraft((current) => ({
                        ...current,
                        attachments: current.attachments.includes(cid)
                          ? current.attachments
                          : [...current.attachments, cid],
                      }))}
                      onRemove={(cid) => setReportDraft((current) => ({
                        ...current,
                        attachments: current.attachments.filter((attachment) => attachment !== cid),
                      }))}
                      onUploadError={(msg) => setErrorMessage(msg)}
                      disabled={reportDraft.attachments.length >= MAX_REPORT_ATTACHMENTS}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  disabled={attachmentSlots.length >= MAX_REPORT_ATTACHMENTS || reportDraft.attachments.length >= MAX_REPORT_ATTACHMENTS}
                  onClick={() => {
                    const slot = nextAttachmentSlot.current++;
                    setAttachmentSlots((slots) => [...slots, slot]);
                  }}
                  className="mt-2 border border-white/20 px-3 py-2 text-xs disabled:opacity-40"
                >
                  Add another attachment
                </button>
                {fieldErrors.attachments && <p role="alert" className="mt-1 text-xs text-red-300">{fieldErrors.attachments}</p>}
              </div>

              {/* Sentiment / Rating */}
              <div>
                <label htmlFor={ratingId} className="block text-sm font-medium text-foreground">
                  Overall Rating: {sentiment} / 5
                </label>
                <input
                  id={ratingId}
                  type="range"
                  min="1"
                  max="5"
                  value={sentiment}
                  onChange={(e) => setSentiment(parseInt(e.target.value, 10))}
                  aria-valuetext={`${sentiment} out of 5`}
                  className="mt-2 w-full accent-brutal-violet"
                />
              </div>

              {/* Stake UX Explanation */}
              <div className="flex gap-3  border border-brutal-violet/30 bg-brutal-violet/10 p-4 text-sm text-foreground">
                <ShieldCheck className="size-5 shrink-0 text-foreground" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-foreground">Refundable Anti-Spam Stake (1 XLM)</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    To maintain high feedback quality, submitting feedback requires a 1 XLM stake. This stake is locked safely in the Soroban smart contract and is <strong>fully refunded</strong> directly to your wallet when the creator approves your submission.
                  </p>
                </div>
              </div>

              {errorMessage && (
                <div
                  id={errorId}
                  role="alert"
                  aria-live="assertive"
                  aria-atomic="true"
                  className="flex items-center gap-2  border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300"
                >
                  <AlertCircle className="size-4 shrink-0 text-red-400" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Submit CTA */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetState}
                  className=" px-4 py-2.5 text-sm font-medium text-muted-foreground hover:bg-white/10 hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2  bg-brutal-violet px-6 py-2.5 text-sm font-semibold text-foreground shadow-lg transition-transform hover:opacity-95 active:scale-[0.98]"
                >
                  <UploadCloud className="size-4" aria-hidden="true" />
                  Upload & Submit On-Chain
                </button>
              </div>
            </form>
          )}

          {step === "uploading_ipfs" && (
            <div data-step-focus tabIndex={-1} className="py-10 text-center space-y-4">
              <Loader2 className="mx-auto size-10 animate-spin text-foreground" aria-hidden="true" />
              <h3 className="text-lg font-semibold">Step 1: Uploading to IPFS...</h3>
              <p className="max-w-md mx-auto text-sm text-muted-foreground">
                Packaging feedback and pinning proof to backend IPFS node to generate content identifier (CID).
              </p>
            </div>
          )}

          {step === "signing_chain" && (
            <div data-step-focus tabIndex={-1} className="py-10 text-center space-y-4">
              <Loader2 className="mx-auto size-10 animate-spin text-foreground" aria-hidden="true" />
              <h3 className="text-lg font-semibold">Step 2: Submitting to Soroban Contract...</h3>
              <p className="max-w-md mx-auto text-sm text-muted-foreground">
                Please approve the transaction in your Freighter wallet. CID <code className="text-foreground">{uploadedCid?.slice(0, 16)}...</code> will be recorded on-chain.
              </p>
            </div>
          )}

          {step === "success" && receipt && (
            <div data-step-focus tabIndex={-1} className="py-6 text-center space-y-4">
              <CheckCircle2 className="mx-auto size-14 text-emerald-400" aria-hidden="true" />
              <h3 className="text-xl font-bold text-foreground">Feedback Submitted Successfully!</h3>
              <p className="text-sm text-foreground/75">
                Your proof has been pinned to IPFS and submitted to the <code className="text-foreground">quid-store</code> smart contract.
              </p>

              <div className=" border border-foreground/30 brutal-border bg-background p-4 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">IPFS CID:</span>
                  <span className="font-mono text-foreground">{receipt.cid}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Transaction:</span>
                  <span className="font-mono text-muted-foreground">{receipt.txHash.slice(0, 18)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Stake Status:</span>
                  <span className="text-emerald-400 font-medium">1 XLM Locked (Refundable)</span>
                </div>
              </div>

              <div className="pt-3">
                <button
                  type="button"
                  onClick={resetState}
                  className=" bg-brutal-violet px-8 py-2.5 text-sm font-semibold text-foreground hover:opacity-95"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {step === "error" && (
            <div
              data-step-focus
              tabIndex={-1}
              role="alert"
              aria-live="assertive"
              aria-atomic="true"
              className="py-6 text-center space-y-4"
            >
              <AlertCircle className="mx-auto size-12 text-red-400" aria-hidden="true" />
              <h3 className="text-lg font-bold text-foreground">Submission Failed</h3>
              <p className="text-sm text-red-300 max-w-md mx-auto">{errorMessage}</p>

              <div className="flex justify-center gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setStep("form")}
                  className=" border border-white/20 px-5 py-2 text-sm font-medium text-foreground hover:bg-white/10"
                >
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={resetState}
                  className=" px-5 py-2 text-sm text-muted-foreground hover:text-foreground"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
