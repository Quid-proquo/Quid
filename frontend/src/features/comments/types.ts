export type CommentAuthorRole = "creator" | "hunter";

export const COMMENT_MAX_LENGTH = 4000;
export const COMMENT_EDIT_WINDOW_MS = 15 * 60 * 1000;

export interface SubmissionComment {
  id: string;
  submissionId: string;
  authorAddress: string;
  authorRole: CommentAuthorRole;
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
  editedAt: string | null;
  /** Set on comments the current viewer sent, before the server confirms them. */
  pending?: boolean;
}

export function canEditComment(
  comment: SubmissionComment,
  viewerAddress: string,
  now = Date.now(),
): boolean {
  if (comment.authorAddress !== viewerAddress) return false;
  const createdAt = new Date(comment.createdAt).getTime();
  return now - createdAt <= COMMENT_EDIT_WINDOW_MS;
}
