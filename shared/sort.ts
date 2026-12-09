import type { Entry } from "./files";

/** The same orders as Paseo's own Files tree, cycled by the sort button. */
export const SORT_OPTIONS = ["name", "modified", "size"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export const SORT_LABELS: Record<SortOption, string> = {
  name: "Name",
  modified: "Modified",
  size: "Size",
};

export function nextSort(current: SortOption): SortOption {
  return SORT_OPTIONS[(SORT_OPTIONS.indexOf(current) + 1) % SORT_OPTIONS.length];
}

const byName = (a: Entry, b: Entry) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/** Folders first, then A→Z, newest first, or largest first. Ties fall back to the name. */
export function sortEntries(entries: readonly Entry[], sort: SortOption): Entry[] {
  return [...entries].sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1;
    const primary = sort === "modified" ? b.modified - a.modified : sort === "size" ? b.size - a.size : 0;
    return primary || byName(a, b);
  });
}
