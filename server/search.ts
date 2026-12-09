import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { SEARCH_LIMIT, type searchFiles } from "../shared/files";
import { ancestorsOf, baseName, isHiddenPath, joinPath } from "../shared/paths";
import { type Candidate, rankMatches } from "../shared/search";
import { gitFileList } from "./git";
import { fileIcon, folderIcons, iconPayload } from "./icons";
import { resolveInside } from "./workspace";

/** How long one workspace's file list is reused while the user types. */
const INDEX_TTL_MS = 5_000;
/** Most paths read from git, and from a folder walk outside a repository. */
const MAX_GIT_PATHS = 200_000;
const MAX_WALK_PATHS = 50_000;
/** Skipped by the walk outside a repository, where there is no .gitignore to go by. */
const WALK_SKIP = new Set([".git", "node_modules"]);

type Index = { candidates: Candidate[]; truncated: boolean };
const cache = new Map<string, { at: number; index: Promise<Index> }>();

function fromFiles(files: readonly string[], truncated: boolean): Index {
  const dirs = new Set<string>();
  for (const f of files) for (const d of ancestorsOf(f)) dirs.add(d);
  return {
    candidates: [...[...dirs].map((path) => ({ path, dir: true })), ...files.map((path) => ({ path, dir: false }))],
    truncated,
  };
}

async function walk(root: string): Promise<Index> {
  const candidates: Candidate[] = [];
  const queue = [""];
  for (let next = 0; next < queue.length; next++) {
    const rel = queue[next];
    const dirents = await readdir(join(root, rel), { withFileTypes: true }).catch(() => []);
    for (const d of dirents) {
      if (WALK_SKIP.has(d.name)) continue;
      if (candidates.length >= MAX_WALK_PATHS) return { candidates, truncated: true };
      const path = joinPath(rel, d.name);
      const dir = d.isDirectory();
      candidates.push({ path, dir });
      if (dir) queue.push(path);
    }
  }
  return { candidates, truncated: false };
}

async function buildIndex(root: string): Promise<Index> {
  const files = await gitFileList(root);
  if (!files) return walk(root);
  return fromFiles(files.slice(0, MAX_GIT_PATHS), files.length > MAX_GIT_PATHS);
}

function indexFor(root: string): Promise<Index> {
  const now = Date.now();
  const hit = cache.get(root);
  if (hit && now - hit.at < INDEX_TTL_MS) return hit.index;
  const index = buildIndex(root);
  cache.set(root, { at: now, index });
  index.catch(() => cache.delete(root));
  return index;
}

/** Drops cached file lists, so the next search reads the disk again. */
export function clearSearchCache(): void {
  cache.clear();
}

export async function searchWorkspace({
  root,
  query,
  showHidden,
}: RpcInput<typeof searchFiles>): Promise<RpcOutput<typeof searchFiles>> {
  const folder = resolveInside(root, "");
  const index = await indexFor(folder);
  const visible = showHidden ? index.candidates : index.candidates.filter((c) => !isHiddenPath(c.path));
  const matches = rankMatches(visible, query, SEARCH_LIMIT).map((c) => ({
    ...c,
    icon: c.dir ? folderIcons(baseName(c.path)).icon : fileIcon(baseName(c.path)),
  }));
  return { matches, truncated: index.truncated, ...iconPayload(matches.map((m) => m.icon)) };
}
