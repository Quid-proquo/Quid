/** FE-042: human-friendly "closes in" text for a mission deadline. */
export function formatDeadline(deadline: string | null, now: Date = new Date()): { label: string; urgent: boolean; closed: boolean } {
  if (!deadline) return { label: "No deadline", urgent: false, closed: false };
  const ms = new Date(deadline).getTime() - now.getTime();
  if (Number.isNaN(ms)) return { label: "No deadline", urgent: false, closed: false };
  if (ms <= 0) return { label: "Closed", urgent: false, closed: true };
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return { label: `Closes in ${Math.max(1, Math.floor(ms / 60_000))}m`, urgent: true, closed: false };
  if (hours < 24) return { label: `Closes in ${hours}h`, urgent: true, closed: false };
  const days = Math.floor(hours / 24);
  return { label: `Closes in ${days}d`, urgent: false, closed: false };
}
