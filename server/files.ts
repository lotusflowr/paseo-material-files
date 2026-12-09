import { readdir, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { spawnProcess } from "@getpaseo/plugin/server";
import type { Entry, listFolder } from "../shared/files";
import { ICON_DATA, SVGS } from "./icons.generated";

const MAX_ENTRIES = 5000;
const HIDDEN = new Set([".git"]);
const GIT_TIMEOUT_MS = 5000;
const LIGHT = ICON_DATA.light as Record<string, string>;

/**
 * Which of `names` (entries of `folder`) git ignores. Folders carry a trailing "/" so patterns
 * like `build/` match them. Outside a repository, or if git is missing or slow, nothing is.
 */
function ignoredNames(folder: string, names: { name: string; dir: boolean }[]): Promise<Set<string>> {
  if (names.length === 0) return Promise.resolve(new Set());
  return new Promise((done) => {
    const ignored = new Set<string>();
    let out = "";
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      for (const p of out.split("\0")) if (p) ignored.add(p.replace(/\/$/, ""));
      done(ignored);
    };
    let child: ReturnType<typeof spawnProcess>;
    try {
      child = spawnProcess("git", ["check-ignore", "--stdin", "-z"], { cwd: folder, stdio: "pipe" });
    } catch {
      settled = true;
      done(ignored);
      return;
    }
    const timer = setTimeout(() => {
      out = "";
      child.kill();
      finish();
    }, GIT_TIMEOUT_MS);
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => (out += chunk));
    // Exit 1 means "none ignored"; 128 means "not a repository". Both leave `out` empty.
    child.on("close", finish);
    child.on("error", () => {
      out = "";
      finish();
    });
    child.stdin?.on("error", () => {});
    child.stdin?.end(names.map((n) => (n.dir ? `${n.name}/` : n.name)).join("\0") + "\0");
  });
}

function fileIcon(name: string): string {
  const lower = name.toLowerCase();
  const byName = (ICON_DATA.names as Record<string, string>)[lower];
  if (byName) return byName;
  // "gpui-kit.d.ts" tries "kit.d.ts", then "d.ts", then "ts": the longest known suffix wins.
  const exts = ICON_DATA.exts as Record<string, string>;
  for (let i = lower.indexOf("."); i !== -1; i = lower.indexOf(".", i + 1)) {
    const hit = exts[lower.slice(i + 1)];
    if (hit) return hit;
  }
  return ICON_DATA.file;
}

function folderIcons(name: string): { icon: string; iconOpen: string } {
  const lower = name.toLowerCase();
  const closed = (ICON_DATA.folders as Record<string, string>)[lower];
  const open = (ICON_DATA.foldersOpen as Record<string, string>)[lower];
  return {
    icon: closed ?? ICON_DATA.folder,
    iconOpen: open ?? (closed && SVGS[`${closed}-open`] ? `${closed}-open` : ICON_DATA.folderOpen),
  };
}

function byName(a: Entry, b: Entry): number {
  if (a.dir !== b.dir) return a.dir ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
}

export async function listWorkspaceFolder({
  root,
  path,
}: RpcInput<typeof listFolder>): Promise<RpcOutput<typeof listFolder>> {
  const base = resolve(root);
  const target = resolve(base, path);
  const rel = relative(base, target);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`${path} is outside the workspace`);
  }

  const dirents = await readdir(target, { withFileTypes: true });
  const truncated = dirents.length > MAX_ENTRIES;
  const found: { name: string; dir: boolean }[] = [];
  for (const d of dirents.slice(0, MAX_ENTRIES)) {
    if (HIDDEN.has(d.name)) continue;
    let dir = d.isDirectory();
    if (d.isSymbolicLink()) {
      dir = await stat(join(target, d.name)).then(
        (s) => s.isDirectory(),
        () => false,
      );
    }
    found.push({ name: d.name, dir });
  }
  const ignored = await ignoredNames(target, found);
  const entries: Entry[] = found.map(({ name, dir }) => ({
    name,
    dir,
    ignored: ignored.has(name),
    ...(dir ? folderIcons(name) : { icon: fileIcon(name) }),
  }));
  entries.sort(byName);

  const icons: Record<string, string> = {};
  const light: Record<string, string> = {};
  const add = (key: string) => {
    if (!icons[key] && SVGS[key]) icons[key] = SVGS[key];
  };
  for (const e of entries) {
    for (const key of [e.icon, e.iconOpen]) {
      if (!key) continue;
      add(key);
      const twin = LIGHT[key];
      if (twin && SVGS[twin]) {
        light[key] = twin;
        add(twin);
      }
    }
  }
  return { entries, icons, light, truncated };
}
