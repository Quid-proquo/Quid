export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore?: boolean;
  totalCount?: number;
}

export function parseCursorPage<T>(value: unknown): CursorPage<T> {
  if (
    typeof value !== "object" ||
    value === null ||
    !("items" in value) ||
    !Array.isArray(value.items) ||
    !("nextCursor" in value) ||
    (value.nextCursor !== null && typeof value.nextCursor !== "string") ||
    ("hasMore" in value && typeof value.hasMore !== "boolean") ||
    ("totalCount" in value &&
      (typeof value.totalCount !== "number" ||
        !Number.isInteger(value.totalCount) ||
        value.totalCount < 0))
  ) {
    throw new Error("The API returned an invalid cursor page.");
  }

  return value as CursorPage<T>;
}
