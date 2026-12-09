import { resolve } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { execCommand } from "@getpaseo/plugin/server";
import { type GitStatusCode, STATUS_PRIORITY, type workspaceStatus } from "../shared/status";

const GIT_TIMEOUT_MS = 10_000;
const MAX_BUFFER = 32 * 1024 * 1024;

const NOT_A_REPO: RpcOutput<typeof workspaceStatus> = { repo: false, files: {}, folders: {} };

/** Maps porcelain v1 "XY" to one code. */
function codeOf(xy: string): GitStatusCode {
  if (xy === "??") return "U";
  if (xy.includes("U") || xy === "AA" || xy === "DD") return "C";
  if (xy.includes("D")) return "D";
  if (xy[0] === "R" || xy[0] === "C") return "R";
  if (xy[0] === "A") return "A";
  return "M";
}

function stronger(a: GitStatusCode | undefined, b: GitStatusCode): GitStatusCode {
  if (!a) return b;
  return STATUS_PRIORITY.indexOf(a) <= STATUS_PRIORITY.indexOf(b) ? a : b;
}

export async function getWorkspaceStatus({
  root,
}: RpcInput<typeof workspaceStatus>): Promise<RpcOutput<typeof workspaceStatus>> {
  const cwd = resolve(root);
  let prefix: string;
  let out: string;
  try {
    // Porcelain paths are relative to the repository root; the prefix maps them to `root`.
    prefix = (await execCommand("git", ["rev-parse", "--show-prefix"], { cwd, timeout: GIT_TIMEOUT_MS })).stdout.trim();
    out = (
      await execCommand("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"], {
        cwd,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: MAX_BUFFER,
      })
    ).stdout;
  } catch {
    return NOT_A_REPO;
  }

  const files: Record<string, GitStatusCode> = {};
  const folders: Record<string, GitStatusCode> = {};
  const parts = out.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const record = parts[i];
    if (record.length < 4) continue;
    const xy = record.slice(0, 2);
    // A rename or copy is followed by its original path, which is not shown.
    if (xy[0] === "R" || xy[0] === "C") i++;
    let path = record.slice(3);
    if (!path.startsWith(prefix)) continue;
    path = path.slice(prefix.length).replace(/\/$/, "");
    if (!path) continue;
    const code = codeOf(xy);
    files[path] = stronger(files[path], code);
    for (let slash = path.lastIndexOf("/"); slash > 0; slash = path.lastIndexOf("/", slash - 1)) {
      const dir = path.slice(0, slash);
      folders[dir] = stronger(folders[dir], code);
    }
  }
  return { repo: true, files, folders };
}
