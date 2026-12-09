import { lstat, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";

export type Rooted<T> = Omit<T, "workspaceId"> & { root: string };

export const OUTSIDE_WORKSPACE = "That path is outside the workspace";

export function checkRequestPath(path: string): void {
  if (path.includes("\0")) throw new Error("A path can't contain NUL");
  if (path.includes("\\")) throw new Error(`Names with \\ can't be used: ${path}`);
  if (path.startsWith("/") || /^[a-zA-Z]:/.test(path)) throw new Error(`${path} is not relative to the workspace`);
  if (path.split("/").some((s) => s === "." || s === "..")) throw new Error(`${path} leads outside the workspace`);
}

function inside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return !(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel));
}

function isUnresolvable(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP";
}

class BrokenLink extends Error {
  constructor(readonly at: string) {
    super("broken link");
  }
}

async function realAncestor(path: string): Promise<string> {
  for (let p = path; ; p = dirname(p)) {
    try {
      return await realpath(p);
    } catch (error) {
      if (!isUnresolvable(error)) throw error;
      if (await lstat(p).then(() => true, () => false)) throw new BrokenLink(p);
      if (dirname(p) === p) throw error;
    }
  }
}

export async function resolveReal(root: string, path: string, { forEntry = false } = {}): Promise<string> {
  if (!isAbsolute(root)) throw new Error("The workspace directory must be absolute");
  checkRequestPath(path);
  const requested = resolve(root, path);
  if (forEntry && requested === resolve(root)) throw new Error("That is the workspace root");
  const realRoot = await realpath(root);
  const real = await realAncestor(forEntry ? dirname(requested) : requested).catch((error: unknown) => {
    if (!(error instanceof BrokenLink)) throw error;
    const link = relative(resolve(root), error.at).split(sep).join("/");
    throw new Error(inside(resolve(root), error.at) && link ? `${link} is a broken link` : OUTSIDE_WORKSPACE);
  });
  if (!inside(realRoot, real)) throw new Error(OUTSIDE_WORKSPACE);
  return requested;
}

const directories = new Map<string, string>();

export function clearWorkspaceCache(): void {
  directories.clear();
}

export async function workspaceDirectory(paseo: PluginHandlerContext["paseo"], workspaceId: string): Promise<string> {
  const cached = directories.get(workspaceId);
  if (cached) return cached;
  const ref = paseo.workspaces.ref(workspaceId);
  if (!ref.directory) await ref.refresh();
  const directory = ref.directory;
  if (!directory) throw new Error("This workspace has no folder on the daemon");
  if (!isAbsolute(directory)) throw new Error("The workspace directory must be absolute");
  directories.set(workspaceId, directory);
  return directory;
}
