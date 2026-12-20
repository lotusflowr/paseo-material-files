import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { SEARCH_LIMIT, type searchFiles } from "../shared/files";
import { ancestorsOf, baseName, isHiddenPath, joinPath } from "../shared/paths";
import { type Candidate, rankMatches } from "../shared/search";
import { gitFileList } from "./git";
import { fileIcon, folderIcons } from "./icons";
import { type Rooted, resolveReal } from "./workspace";

const INDEX_TTL_MS = 5_000;
const MAX_GIT_PATHS = 200_000;
const MAX_WALK_PATHS = 50_000;
const WALK_SKIP = new Set([".git", "node_modules"]);

type Index = { candidates: Candidate[]; truncated: boolean };
const cache = new Map<string, { at: number; index: Promise<Index> }>();

function fromGit(files: readonly string[], folders: readonly string[], truncated: boolean): Index {
  const dirs = new Set<string>();
  for (const f of [...files, ...folders]) for (const d of ancestorsOf(f)) dirs.add(d);
  for (const d of folders) dirs.add(d);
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
  const listed = await gitFileList(root);
  if (!listed) return walk(root);
  const { files, dirs } = listed;
  return fromGit(files.slice(0, MAX_GIT_PATHS), dirs, files.length > MAX_GIT_PATHS);
}

function indexFor(root: string, fresh: boolean): Promise<Index> {
  const now = Date.now();
  const hit = cache.get(root);
  if (hit && !fresh && now - hit.at < INDEX_TTL_MS) return hit.index;
  const index = buildIndex(root);
  cache.set(root, { at: now, index });
  index.catch(() => cache.delete(root));
  return index;
}

// Both indexes list a link as a file. One that leads outside the workspace or nowhere can't be opened.
async function isOutsideLink(root: string, path: string): Promise<boolean> {
  const link = await lstat(join(root, path)).then((s) => s.isSymbolicLink(), () => false);
  return link && resolveReal(root, path).then(() => false, () => true);
}

export function clearSearchCache(): void {
  cache.clear();
}

export async function searchWorkspace({
  root,
  query,
  showHidden,
  fresh = false,
}: Rooted<RpcInput<typeof searchFiles>>): Promise<RpcOutput<typeof searchFiles>> {
  const folder = await resolveReal(root, "");
  const index = await indexFor(folder, fresh);
  const visible = showHidden ? index.candidates : index.candidates.filter((c) => !isHiddenPath(c.path));
  const matches = await Promise.all(
    rankMatches(visible, query, SEARCH_LIMIT).map(async (c) => ({
      ...c,
      icon: c.dir ? folderIcons(baseName(c.path)).icon : fileIcon(baseName(c.path)),
      ...(!c.dir && (await isOutsideLink(folder, c.path)) ? { outsideLink: true } : {}),
    })),
  );
  return { matches, truncated: index.truncated };
}
