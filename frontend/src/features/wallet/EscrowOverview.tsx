"use client";

import Link from "next/link";
import { Download, Lock, RefreshCw } from "lucide-react";
import { getApiErrorMessage } from "@/lib/errorMap";
import { cn } from "@/lib/utils";
import {
  SPEND_LABELS,
  formatUnits,
  spendHistoryToCsv,
  type EscrowOverviewData,
} from "./creator-escrow";

export interface EscrowOverviewProps {
  data: EscrowOverviewData | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}

/** Human label for a reward token contract id. */
export function tokenLabel(token: string): string {
  const native = [process.env.NEXT_PUBLIC_NATIVE_TOKEN_ID, process.env.NEXT_PUBLIC_REWARD_TOKEN_XLM].filter(Boolean);
  if (native.includes(token)) return "XLM";
  return token.length > 12 ? `${token.slice(0, 4)}…${token.slice(-4)}` : token;
}

function downloadCsv(data: EscrowOverviewData) {
  const csv = spendHistoryToCsv(data.history, tokenLabel);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `quid-spend-history-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const STAT = "brutal-border bg-card p-4";

/**
 * FE-078: what a creator has in escrow per mission, pending payouts, fees and
 * a CSV-exportable spend history. Figures come from on-chain mission reads.
 */
export function EscrowOverview({ data, loading, error, onRetry }: EscrowOverviewProps) {
  if (loading && !data) {
    return (
      <section aria-busy="true" aria-label="Loading escrow overview" className="space-y-3">
        <div className="h-6 w-48 animate-pulse bg-foreground/10" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse bg-foreground/10" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !data) {
    const info = getApiErrorMessage(error);
    return (
      <section role="alert" className="brutal-border bg-card p-5">
        <p className="font-bold">Couldn’t load your escrow: {info.title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{info.description}</p>
        <button type="button" onClick={onRetry} className="mt-4 brutal-border bg-primary px-4 py-2 text-xs font-bold uppercase text-primary-foreground">
          Try again
        </button>
      </section>
    );
  }

  if (!data) return null;

  const hasMissions = data.missions.length > 0;

  return (
    <section aria-labelledby="escrow-heading" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="escrow-heading" className="flex items-center gap-2 text-xl font-black uppercase">
          <Lock className="size-5" aria-hidden="true" /> Escrow &amp; spend
        </h2>
        <div className="flex gap-2">
          <button type="button" onClick={onRetry} disabled={loading} className="inline-flex items-center gap-2 brutal-border bg-card px-3 py-2 text-xs font-bold uppercase disabled:opacity-50">
            <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => downloadCsv(data)}
            disabled={data.history.length === 0}
            className="inline-flex items-center gap-2 brutal-border bg-primary px-3 py-2 text-xs font-bold uppercase text-primary-foreground disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden="true" /> Export CSV
          </button>
        </div>
      </div>

      {!hasMissions ? (
        <div className="brutal-border bg-card p-6 text-center">
          <p className="font-bold">Nothing in escrow</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.unpublished.length > 0
              ? "Your missions are drafts. Escrow is locked when you publish one on-chain."
              : "Publish a mission to fund its reward escrow."}
          </p>
          <Link href="/creator/missions/new" className="mt-4 inline-block brutal-border bg-primary px-4 py-2 text-xs font-bold uppercase text-primary-foreground">
            Create a mission
          </Link>
        </div>
      ) : (
        <>
          {data.totals.map((t) => (
            <div key={t.token} className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid={`totals-${t.token}`}>
              <div className={STAT}>
                <p className="text-xs uppercase text-muted-foreground">Locked in escrow</p>
                <p className="mt-1 text-xl font-black" data-testid="total-locked">{formatUnits(t.locked)} {tokenLabel(t.token)}</p>
              </div>
              <div className={STAT}>
                <p className="text-xs uppercase text-muted-foreground">Pending payouts</p>
                <p className="mt-1 text-xl font-black" data-testid="total-pending">{formatUnits(t.pendingPayouts)} {tokenLabel(t.token)}</p>
              </div>
              <div className={STAT}>
                <p className="text-xs uppercase text-muted-foreground">Paid to hunters</p>
                <p className="mt-1 text-xl font-black" data-testid="total-released">{formatUnits(t.released)} {tokenLabel(t.token)}</p>
              </div>
              <div className={STAT}>
                <p className="text-xs uppercase text-muted-foreground">Fees paid</p>
                <p className="mt-1 text-xl font-black" data-testid="total-fees">{formatUnits(t.fees)} {tokenLabel(t.token)}</p>
              </div>
            </div>
          ))}

          <div className="overflow-x-auto brutal-border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">Escrow by mission</caption>
              <thead className="border-b-2 border-foreground text-left text-xs uppercase">
                <tr>
                  <th className="p-3">Mission</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Funded</th>
                  <th className="p-3 text-right">Paid out</th>
                  <th className="p-3 text-right">Locked</th>
                  <th className="p-3 text-right">Pending</th>
                </tr>
              </thead>
              <tbody>
                {data.missions.map((m) => (
                  <tr key={m.missionId} className="border-b border-foreground/20 last:border-0">
                    <td className="p-3">
                      <Link href={`/creator/missions/${encodeURIComponent(m.missionId)}`} className="font-semibold underline">
                        {m.title}
                      </Link>
                    </td>
                    <td className="p-3 uppercase">{m.status}</td>
                    <td className="p-3 text-right font-mono">{formatUnits(m.funded)}</td>
                    <td className="p-3 text-right font-mono">{formatUnits(m.released)}</td>
                    <td className="p-3 text-right font-mono font-bold">{formatUnits(m.locked)}</td>
                    <td className="p-3 text-right font-mono">{formatUnits(m.pendingPayouts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-black uppercase">Spend history</h3>
            <ul className="divide-y divide-foreground/20 brutal-border bg-card" aria-label="Spend history">
              {data.history.map((entry, index) => (
                <li key={`${entry.missionId}-${entry.kind}-${index}`} className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold">{SPEND_LABELS[entry.kind]}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {entry.missionTitle} · {new Date(entry.date).toLocaleDateString()}
                    </p>
                  </div>
                  <span className={cn("font-mono", entry.amount < BigInt(0) && "text-green-700")}>
                    {entry.amount < BigInt(0) ? "+" : "−"}
                    {formatUnits(entry.amount < BigInt(0) ? -entry.amount : entry.amount)} {tokenLabel(entry.token)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      {data.failed.length > 0 && (
        <p role="status" className="text-xs text-red-700">
          Couldn’t read {data.failed.length} mission(s) from the network: {data.failed.map((f) => f.title).join(", ")}. Totals exclude them.
        </p>
      )}
    </section>
  );
}
