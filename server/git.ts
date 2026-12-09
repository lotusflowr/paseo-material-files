import { execCommand, spawnProcess } from "@getpaseo/plugin/server";

const GIT_TIMEOUT_MS = 5_000;
const LIST_TIMEOUT_MS = 15_000;
const MAX_BUFFER = 64 * 1024 * 1024;

/**
 * Which of `entries` (all inside `folder`) git ignores. Folders get a trailing "/" so patterns like
 * `build/` match them. Outside a repository, or when git is missing or slow, none are.
 */
export function ignoredNames(folder: string, entries: readonly { name: string; dir: boolean }[]): Promise<Set<string>> {
  const ignored = new Set<string>();
  if (entries.length === 0) return Promise.resolve(ignored);
  return new Promise((done) => {
    let out = "";
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (ok) for (const p of out.split("\0")) if (p) ignored.add(p.replace(/\/$/, ""));
      done(ignored);
    };
    let child: ReturnType<typeof spawnProcess>;
    try {
      child = spawnProcess("git", ["check-ignore", "--stdin", "-z"], { cwd: folder, stdio: "pipe" });
    } catch {
      finish(false);
      return;
    }
    timer = setTimeout(() => {
      child.kill();
      finish(false);
    }, GIT_TIMEOUT_MS);
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => (out += chunk));
    // Exit 1 means "none ignored" and 128 "not a repository"; both leave `out` empty.
    child.on("close", () => finish(true));
    child.on("error", () => finish(false));
    child.stdin?.on("error", () => {});
    child.stdin?.end(entries.map((e) => (e.dir ? `${e.name}/` : e.name)).join("\0") + "\0");
  });
}

/**
 * Files git knows about under `root`, relative to it: tracked files that still exist plus untracked
 * files that are not ignored. Null outside a repository or when git fails.
 */
export async function gitFileList(root: string): Promise<string[] | null> {
  const run = (args: string[]) =>
    execCommand("git", args, { cwd: root, timeout: LIST_TIMEOUT_MS, maxBuffer: MAX_BUFFER }).then((r) => r.stdout);
  try {
    const [all, deleted] = await Promise.all([
      run(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]),
      run(["ls-files", "-z", "--deleted"]),
    ]);
    const gone = new Set(deleted.split("\0"));
    return [...new Set(all.split("\0"))].filter((p) => p && !gone.has(p));
  } catch {
    return null;
  }
}
