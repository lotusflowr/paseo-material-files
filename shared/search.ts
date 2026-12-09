import { baseName } from "./paths";

export type Candidate = { path: string; dir: boolean };

/** How well `query` (lower case) matches a path; lower is better, null is no match. */
function score(path: string, query: string): number | null {
  const lowerPath = path.toLowerCase();
  const name = baseName(lowerPath);
  if (!query.includes("/")) {
    if (name === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(query)) return 2;
  }
  if (lowerPath.includes(query)) return 3;
  // Letters in order, anywhere in the path: "mfp" finds "material-files-panel".
  let at = 0;
  for (const ch of query) {
    at = lowerPath.indexOf(ch, at);
    if (at === -1) return null;
    at++;
  }
  return 4;
}

/**
 * The best `limit` matches for `query` among `candidates`: name matches before path matches
 * before scattered-letter matches, then shorter paths, then A→Z.
 */
export function rankMatches(candidates: Iterable<Candidate>, query: string, limit: number): Candidate[] {
  const q = query.trim().toLowerCase().replace(/\\/g, "/");
  if (!q) return [];
  const hits: { c: Candidate; s: number }[] = [];
  for (const c of candidates) {
    const s = score(c.path, q);
    if (s !== null) hits.push({ c, s });
  }
  hits.sort((a, b) => a.s - b.s || a.c.path.length - b.c.path.length || a.c.path.localeCompare(b.c.path));
  return hits.slice(0, limit).map((h) => h.c);
}
