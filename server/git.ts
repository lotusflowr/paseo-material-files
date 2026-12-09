import { findGit, runTool } from "./exec";

const GIT_TIMEOUT_MS = 5_000;
const LIST_TIMEOUT_MS = 15_000;
export const GIT_CACHE_MS = 30_000;

export function literal(path: string): string {
  return `:(literal)${path}`;
}

const repoCache = new Map<string, { at: number; repo: Promise<boolean> }>();
const ignoreCache = new Map<string, { at: number; signature: string; ignored: Set<string> }>();

export function clearGitCache(): void {
  repoCache.clear();
  ignoreCache.clear();
}

export function gitCacheSize(): number {
  return repoCache.size + ignoreCache.size;
}

function sweep(cache: Map<string, { at: number }>, now: number): void {
  for (const [key, entry] of cache) if (now - entry.at >= GIT_CACHE_MS) cache.delete(key);
}

export async function isGitRepo(folder: string): Promise<boolean> {
  const now = Date.now();
  const hit = repoCache.get(folder);
  if (hit && now - hit.at < GIT_CACHE_MS) return hit.repo;
  const repo = (async () => {
    const git = await findGit();
    if (!git) return false;
    const r = await runTool(git, ["-C", folder, "rev-parse", "--is-inside-work-tree"], { timeoutMs: GIT_TIMEOUT_MS });
    return r?.code === 0 && r.stdout.trim() === "true";
  })();
  sweep(repoCache, now);
  repoCache.set(folder, { at: now, repo });
  return repo;
}

type Listed = { name: string; dir: boolean; modified: number };

export async function ignoredNames(folder: string, entries: readonly Listed[]): Promise<Set<string>> {
  if (entries.length === 0 || !(await isGitRepo(folder))) return new Set();
  const signature = entries.map((e) => `${e.name}\0${e.dir ? 1 : 0}\0${e.modified}`).join("\n");
  const now = Date.now();
  const hit = ignoreCache.get(folder);
  if (hit && hit.signature === signature && now - hit.at < GIT_CACHE_MS) return hit.ignored;
  const git = await findGit();
  if (!git) return new Set();
  // CAVEAT: check-ignore rejects :(literal); a "./" prefix keeps names like ":x" from parsing as magic.
  // CAVEAT: folders need a trailing / or git misses `build/` patterns.
  const input = entries.map((e) => `./${e.name}${e.dir ? "/" : ""}`).join("\0") + "\0";
  const r = await runTool(git, ["-C", folder, "check-ignore", "--stdin", "-z"], { input, timeoutMs: GIT_TIMEOUT_MS });
  const ignored = new Set<string>();
  if (!r || (r.code !== 0 && r.code !== 1)) return ignored;
  for (const p of r.stdout.split("\0")) if (p) ignored.add(p.replace(/^\.\//, "").replace(/\/$/, ""));
  sweep(ignoreCache, now);
  ignoreCache.set(folder, { at: now, signature, ignored });
  return ignored;
}

export type GitFiles = { files: string[]; dirs: string[] };

export async function gitFileList(root: string): Promise<GitFiles | null> {
  if (!(await isGitRepo(root))) return null;
  const git = await findGit();
  if (!git) return null;
  const run = (args: string[]) => runTool(git, ["-C", root, "ls-files", "-z", ...args], { timeoutMs: LIST_TIMEOUT_MS });
  const [staged, others, deleted] = await Promise.all([
    run(["-s", "--cached"]),
    run(["--others", "--exclude-standard"]),
    run(["--deleted"]),
  ]);
  if (!staged || !others || !deleted || staged.code !== 0 || others.code !== 0 || deleted.code !== 0) return null;
  const gone = new Set(deleted.stdout.split("\0"));
  const files = new Set<string>();
  const dirs = new Set<string>();
  for (const line of staged.stdout.split("\0")) {
    const tab = line.indexOf("\t");
    if (tab === -1) continue;
    const path = line.slice(tab + 1);
    if (!path || gone.has(path)) continue;
    if (line.startsWith("160000 ")) dirs.add(path);
    else files.add(path);
  }
  for (const path of others.stdout.split("\0")) {
    if (!path) continue;
    if (path.endsWith("/")) {
      const dir = path.slice(0, -1);
      if (dir) dirs.add(dir);
    } else files.add(path);
  }
  return { files: [...files], dirs: [...dirs] };
}
