"use client";

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useWallet } from "@/context/WalletProvider";
import { toast } from "@/context/ToastContext";
import { getApiErrorMessage } from "@/lib/errorMap";
import { cn } from "@/lib/utils";
import { useSavedMissions } from "./saved-missions-store";

export interface SaveButtonProps {
  missionId: string;
  missionTitle?: string;
  className?: string;
  /** Compact icon-only variant for dense cards. */
  compact?: boolean;
}

/**
 * FE-042: save / unsave a mission with an optimistic toggle. The UI flips at
 * once; if the server refuses, it flips back and a toast explains why.
 */
export function SaveButton({ missionId, missionTitle, className, compact = false }: SaveButtonProps) {
  const { publicKey } = useWallet();
  const saved = useSavedMissions(publicKey);
  const isSaved = saved.isSaved(missionId);
  const label = isSaved ? "Saved" : "Save";
  const name = missionTitle ? `${isSaved ? "Unsave" : "Save"} ${missionTitle}` : `${isSaved ? "Unsave" : "Save"} mission`;

  const onClick = async () => {
    if (!publicKey) {
      toast.info("Connect your wallet to save missions.");
      return;
    }
    try {
      const nowSaved = await saved.toggle(missionId);
      toast.success(nowSaved ? "Mission saved. We’ll remind you 24 hours before it closes." : "Removed from saved missions.");
    } catch (error) {
      toast.error(getApiErrorMessage(error).title);
    }
  };

  const Icon = isSaved ? BookmarkCheck : Bookmark;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSaved}
      aria-label={name}
      title={name}
      disabled={saved.isPending(missionId)}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 brutal-border px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60",
        isSaved ? "bg-foreground text-background" : "bg-card text-foreground hover:bg-foreground/5",
        className,
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </button>
  );
}
