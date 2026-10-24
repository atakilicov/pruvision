export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

/** Builds a page from rows that were fetched with `take: limit + 1`. */
export function toCursorPage<T extends { id: string }>(
  rows: T[],
  limit: number,
): CursorPage<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

export function mapPage<T, R>(
  page: CursorPage<T>,
  map: (item: T) => R,
): CursorPage<R> {
  return { items: page.items.map(map), nextCursor: page.nextCursor };
}
