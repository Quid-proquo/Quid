"use client";

import { useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { toast } from "@/context/ToastContext";
import { useCommentThread } from "./useCommentThread";
import { COMMENT_MAX_LENGTH, canEditComment, type CommentAuthorRole } from "./types";

/**
 * Issue #496: renders comment bodies as plain text only. React escapes string
 * children by default, so a `<script>` in `body` is never parsed as markup -
 * this is the sanitization, not an extra library.
 */
function CommentBody({ body }: { body: string }) {
  return (
    <p className="whitespace-pre-wrap text-sm text-foreground">{body}</p>
  );
}

export default function CommentThread({
  submissionId,
  viewerAddress,
  viewerRole,
}: {
  submissionId: string;
  viewerAddress: string | null;
  viewerRole: CommentAuthorRole;
}) {
  const { comments, loading, error, sending, send } = useCommentThread({
    submissionId,
    viewerAddress,
    viewerRole,
  });
  const [draft, setDraft] = useState("");

  const handleSend = async () => {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    try {
      await send(body);
    } catch (cause) {
      setDraft(body);
      toast.error(
        cause instanceof Error ? cause.message : "Could not send your comment.",
      );
    }
  };

  if (!viewerAddress) {
    return (
      <p className="text-sm text-muted-foreground">
        Connect your wallet to join this conversation.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4 border border-foreground/20 bg-background/40 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <MessageCircle className="size-4" />
        Discussion
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading comments...</p>
      ) : error ? (
        <p className="text-sm text-red-400">{error}</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No comments yet. Ask a clarifying question here.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map((comment) => {
            const editable = canEditComment(comment, viewerAddress);
            return (
              <li
                key={comment.id}
                className={`border border-foreground/10 p-3 ${comment.pending ? "opacity-60" : ""}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wide">
                    {comment.authorRole}
                  </span>
                  <span>
                    {new Date(comment.createdAt).toLocaleString()}
                    {comment.editedAt ? " (edited)" : ""}
                    {comment.pending ? " · sending..." : ""}
                    {editable && !comment.pending ? " · editable" : ""}
                  </span>
                </div>
                <div className="mt-2">
                  <CommentBody body={comment.body} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-2">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, COMMENT_MAX_LENGTH))}
          maxLength={COMMENT_MAX_LENGTH}
          placeholder="Write a reply..."
          rows={3}
          className="w-full border border-foreground/30 bg-background p-2 text-sm text-foreground"
        />
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {draft.length}/{COMMENT_MAX_LENGTH}
          </span>
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !draft.trim()}
            className="inline-flex items-center gap-1.5 brutal-border brutal-shadow bg-brutal-yellow px-3 py-1.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="size-4" />
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
