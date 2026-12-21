import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api/client";
import type { CommentAuthorRole, SubmissionComment } from "./types";

type ThreadState =
  | { phase: "loading" }
  | { phase: "ready"; comments: SubmissionComment[] }
  | { phase: "error"; message: string };

function tempId(): string {
  return `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useCommentThread({
  submissionId,
  viewerAddress,
  viewerRole,
}: {
  submissionId: string;
  viewerAddress: string | null;
  viewerRole: CommentAuthorRole;
}) {
  const [state, setState] = useState<ThreadState>({ phase: "loading" });
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!viewerAddress) return;
    setState({ phase: "loading" });
    try {
      const response = await apiFetch(`/submissions/${submissionId}/comments`, {
        address: viewerAddress,
      });
      if (!response.ok) {
        throw new Error(`Unable to load comments (${response.status})`);
      }
      const comments = (await response.json()) as SubmissionComment[];
      setState({ phase: "ready", comments });
    } catch (error) {
      setState({
        phase: "error",
        message: error instanceof Error ? error.message : "Unable to load comments",
      });
    }
  }, [submissionId, viewerAddress]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const send = useCallback(
    async (body: string) => {
      if (!viewerAddress || !body.trim()) return;

      const optimistic: SubmissionComment = {
        id: tempId(),
        submissionId,
        authorAddress: viewerAddress,
        authorRole: viewerRole,
        body,
        attachmentUrl: null,
        createdAt: new Date().toISOString(),
        editedAt: null,
        pending: true,
      };

      setState((prev) =>
        prev.phase === "ready"
          ? { phase: "ready", comments: [...prev.comments, optimistic] }
          : { phase: "ready", comments: [optimistic] },
      );
      setSending(true);

      try {
        const response = await apiFetch(`/submissions/${submissionId}/comments`, {
          address: viewerAddress,
          init: {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body }),
          },
        });
        if (!response.ok) {
          throw new Error(`Unable to send comment (${response.status})`);
        }
        const saved = (await response.json()) as SubmissionComment;
        setState((prev) =>
          prev.phase === "ready"
            ? {
                phase: "ready",
                comments: prev.comments.map((comment) =>
                  comment.id === optimistic.id ? saved : comment,
                ),
              }
            : prev,
        );
      } catch (error) {
        setState((prev) =>
          prev.phase === "ready"
            ? {
                phase: "ready",
                comments: prev.comments.filter((comment) => comment.id !== optimistic.id),
              }
            : prev,
        );
        throw error;
      } finally {
        setSending(false);
      }
    },
    [submissionId, viewerAddress, viewerRole],
  );

  const comments = state.phase === "ready" ? state.comments : [];

  return {
    comments,
    loading: state.phase === "loading",
    error: state.phase === "error" ? state.message : null,
    sending,
    send,
    reload: load,
  };
}
