import type { BigIntStats } from "node:fs";
import { chmod, cp, lstat, mkdir, open, readdir, readlink, realpath, rename, rm, stat, symlink, utimes } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, sep } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { deleteEntry, duplicateEntry, renameEntry, revealEntry } from "../shared/files";
import { joinPath, parentOf, validateNewEntryName } from "../shared/paths";
import { findExecutable, findGit, launchDetached, type LaunchResult, runTool } from "./exec";
import { literal } from "./git";
import { clearSearchCache } from "./search";
import { OUTSIDE_WORKSPACE, type Rooted, resolveReal } from "./workspace";

const GIT_TIMEOUT_MS = 5_000;
export const SYMLINK_NEEDS_DEVELOPER_MODE = "Copying symbolic links needs Developer Mode on Windows";
export const GIT_BUSY = "Git is busy (index.lock); try again";
export const NO_DESKTOP = "The daemon has no desktop session; can't open a file manager";
export const NO_FILE_MANAGER = "No file manager found on the daemon's machine";

function code(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

function isMissing(error: unknown): boolean {
  const c = code(error);
  return c === "ENOENT" || c === "ENOTDIR";
}

function friendly(error: unknown, name: string): Error {
  if (isMissing(error)) return new Error(`${name} no longer exists`);
  if (code(error) === "EEXIST") return new Error(`"${name}" already exists`);
  if (code(error) === "EACCES" || code(error) === "EPERM") return new Error(`No permission to change ${name}`);
  if (code(error)) return new Error(`Couldn't change ${name} (${code(error)})`);
  return error instanceof Error ? error : new Error(String(error));
}

function lstatOrNull(path: string): Promise<BigIntStats | null> {
  return lstat(path, { bigint: true }).catch((error: unknown) => {
    if (isMissing(error)) return null;
    throw error;
  });
}

export async function isCaseOnlyRename(
  source: string,
  target: string,
  sourceStats: BigIntStats,
  targetStats: BigIntStats,
): Promise<boolean> {
  const stableIds = sourceStats.dev !== 0n || sourceStats.ino !== 0n || targetStats.dev !== 0n || targetStats.ino !== 0n;
  const same = stableIds
    ? sourceStats.dev === targetStats.dev && sourceStats.ino === targetStats.ino
    : !sourceStats.isSymbolicLink() &&
      !targetStats.isSymbolicLink() &&
      (await realpath(source)) === (await realpath(target));
  return same && source.toLowerCase() === target.toLowerCase();
}

async function isTracked(git: string, folder: string, name: string): Promise<boolean> {
  const repo = await runTool(git, ["-C", folder, "rev-parse", "--is-inside-work-tree"], { timeoutMs: GIT_TIMEOUT_MS });
  if (!repo || repo.code !== 0 || repo.stdout.trim() !== "true") return false;
  const listed = await runTool(git, ["-C", folder, "ls-files", "-z", "--", literal(name)], { timeoutMs: GIT_TIMEOUT_MS });
  return !!listed && listed.code === 0 && listed.stdout !== "";
}

export async function renameWorkspaceEntry({
  root,
  path,
  newName,
}: Rooted<RpcInput<typeof renameEntry>>): Promise<RpcOutput<typeof renameEntry>> {
  if (newName.includes("/") || newName.includes("\\")) throw new Error("A name can't contain / or \\");
  const problem = validateNewEntryName(newName);
  if (problem) throw new Error(problem);
  const source = await resolveReal(root, path, { forEntry: true });
  const folder = dirname(source);
  const target = join(folder, newName);
  const newPath = joinPath(parentOf(path), newName);
  if (newPath === path) return { path };

  const sourceStats = await lstatOrNull(source);
  if (!sourceStats) throw new Error(`${path} no longer exists`);
  const targetStats = await lstatOrNull(target);
  if (targetStats && !(await isCaseOnlyRename(source, target, sourceStats, targetStats))) {
    throw new Error(`"${newName}" already exists`);
  }

  const git = await findGit();
  if (git && (await isTracked(git, folder, basename(source)))) {
    const caseOnlyFolder = targetStats !== null && sourceStats.isDirectory();
    const moved = caseOnlyFolder
      ? await gitMoveVia(git, folder, basename(source), newName)
      : await gitMove(git, folder, basename(source), newName);
    if (moved && moved.code !== 0) {
      const output = `${moved.stderr}\n${moved.stdout}`;
      if (output.includes("index.lock")) throw new Error(GIT_BUSY);
      const sourceGone = !(await lstatOrNull(source)) || (await isCaseOnlyDone(folder, basename(source), newName));
      if (!(sourceGone && (await lstatOrNull(target)))) throw new Error(output.trim() || `git mv failed (${moved.code})`);
    }
    if (moved) {
      clearSearchCache();
      return { path: newPath };
    }
  }
  try {
    await rename(source, target);
  } catch (error) {
    throw friendly(error, path);
  }
  clearSearchCache();
  return { path: newPath };
}

function gitMove(git: string, folder: string, from: string, to: string) {
  return runTool(git, ["-C", folder, "mv", "--", from, to]);
}

// CAVEAT: git for Windows fails a case-only `git mv` of a folder ("Invalid argument"); go through a temp name.
async function gitMoveVia(git: string, folder: string, from: string, to: string) {
  let temp = "";
  for (let n = 0; !temp || (await lstatOrNull(join(folder, temp))); n++) temp = `${from}.renaming-${process.pid}-${n}`;
  const first = await gitMove(git, folder, from, temp);
  if (!first || first.code !== 0) return first;
  const second = await gitMove(git, folder, temp, to);
  if (!second || second.code !== 0) await gitMove(git, folder, temp, from);
  return second;
}

async function isCaseOnlyDone(folder: string, from: string, to: string): Promise<boolean> {
  if (from.toLowerCase() !== to.toLowerCase()) return false;
  const names = await readdir(folder).catch(() => [] as string[]);
  return names.includes(to) && !names.includes(from);
}

function copyName(name: string, isDir: boolean, n: number): string {
  const ext = isDir ? "" : extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  return `${stem}${n === 1 ? " copy" : ` copy ${n}`}${ext}`;
}

async function recreateLink(from: string, to: string): Promise<void> {
  const linkTarget = await readlink(from);
  if (process.platform !== "win32") {
    await symlink(linkTarget, to);
    return;
  }
  const toDir = await stat(from).then((s) => s.isDirectory(), () => false);
  try {
    if (toDir && isAbsolute(linkTarget)) {
      await symlink(linkTarget, to, "junction").catch(() => symlink(linkTarget, to, "dir"));
    } else {
      await symlink(linkTarget, to, toDir ? "dir" : "file");
    }
  } catch (error) {
    if (code(error) === "EPERM") throw new Error(SYMLINK_NEEDS_DEVELOPER_MODE);
    throw error;
  }
}

async function linksIn(folder: string, path: string): Promise<string[]> {
  const links: string[] = [];
  for (const d of await readdir(folder, { withFileTypes: true })) {
    const inner = joinPath(path, d.name);
    if (d.isSymbolicLink()) links.push(inner);
    else if (d.isDirectory()) links.push(...(await linksIn(join(folder, d.name), inner)));
  }
  return links;
}

async function refuseUnreadableLink(root: string, link: string): Promise<void> {
  const reason = await resolveReal(root, link).then(
    () => null,
    (error: unknown) => (error instanceof Error && error.message === OUTSIDE_WORKSPACE ? "points outside the workspace" : "is broken"),
  );
  if (reason) throw new Error(`${link} ${reason}; Windows can't duplicate a link without reading its target`);
}

async function reserve(target: string, kind: "dir" | "file" | "link", source: string): Promise<boolean> {
  try {
    if (kind === "dir") await mkdir(target);
    else if (kind === "file") await (await open(target, "wx")).close();
    else await recreateLink(source, target);
    return true;
  } catch (error) {
    if (code(error) === "EEXIST") return false;
    throw error;
  }
}

export async function duplicateWorkspaceEntry({
  root,
  path,
}: Rooted<RpcInput<typeof duplicateEntry>>): Promise<RpcOutput<typeof duplicateEntry>> {
  if (path === "") throw new Error("Can't duplicate the workspace root");
  const source = await resolveReal(root, path);
  const stats = await lstatOrNull(source);
  if (!stats) throw new Error(`${path} no longer exists`);
  const kind = stats.isSymbolicLink() ? "link" : stats.isDirectory() ? "dir" : "file";
  const name = basename(source);
  if (kind === "dir" && process.platform === "win32") {
    const links = await linksIn(source, path).catch((error: unknown) => {
      throw friendly(error, path);
    });
    for (const link of links) await refuseUnreadableLink(root, link);
  }

  let target = "";
  try {
    for (let n = 1; ; n++) {
      target = join(dirname(source), copyName(name, kind === "dir", n));
      if (await lstatOrNull(target)) continue;
      if (await reserve(target, kind, source)) break;
    }
  } catch (error) {
    throw friendly(error, path);
  }
  if (kind === "link") {
    clearSearchCache();
    return { path: joinPath(parentOf(path), basename(target)) };
  }

  try {
    if (kind === "file") {
      await cp(source, target, { force: true, preserveTimestamps: true });
    } else {
      const links: string[] = [];
      const filter =
        process.platform === "win32"
          ? async (from: string) => {
              if (from === source) return true;
              const isLink = (await lstat(from)).isSymbolicLink();
              if (isLink) links.push(from);
              return !isLink;
            }
          : undefined;
      await cp(source, target, {
        recursive: true,
        force: false,
        errorOnExist: false,
        verbatimSymlinks: true,
        preserveTimestamps: true,
        filter,
      });
      for (const from of links) {
        await refuseUnreadableLink(root, joinPath(path, relative(source, from).split(sep).join("/")));
        await recreateLink(from, join(target, relative(source, from)));
      }
      await chmod(target, Number(stats.mode & 0o7777n));
      await utimes(target, stats.atime, stats.mtime);
    }
  } catch (error) {
    await rm(target, { recursive: true, force: true }).catch(() => {});
    throw friendly(error, path);
  }
  clearSearchCache();
  return { path: joinPath(parentOf(path), basename(target)) };
}

export async function deleteWorkspaceEntry({
  root,
  path,
}: Rooted<RpcInput<typeof deleteEntry>>): Promise<RpcOutput<typeof deleteEntry>> {
  if (path === "") throw new Error("Can't delete the workspace root");
  const target = await resolveReal(root, path, { forEntry: true });
  const stats = await lstatOrNull(target);
  if (!stats) throw new Error(`${path} no longer exists`);
  try {
    await rm(target, { recursive: stats.isDirectory(), force: false });
  } catch (error) {
    throw friendly(error, path);
  }
  clearSearchCache();
  return { path };
}

export type RevealCommand = { program: string; args: string[]; ignoreExit: boolean; verbatim?: boolean } | { error: string };

function envValue(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const key = Object.keys(env).find((k) => k.toUpperCase() === name);
  return key ? env[key] : undefined;
}

export function revealCommand(platform: NodeJS.Platform, absPath: string, env: NodeJS.ProcessEnv): RevealCommand {
  if (platform === "win32") {
    const systemRoot = envValue(env, "SYSTEMROOT");
    const windows = systemRoot && /^[a-zA-Z]:[\\/]/.test(systemRoot) ? systemRoot : "C:\\Windows";
    // CAVEAT: explorer.exe exits 1 even when it opened the window.
    // CAVEAT: explorer splits arguments at commas and Node quotes only spaces, so the path is quoted by hand.
    const program = `${windows.replace(/[\\/]+$/, "")}\\explorer.exe`;
    return { program, args: [`/select,"${absPath}"`], ignoreExit: true, verbatim: true };
  }
  if (platform === "darwin") return { program: "/usr/bin/open", args: ["-R", absPath], ignoreExit: false };
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return { error: NO_DESKTOP };
  const opener = findExecutable("xdg-open", env, platform);
  if (!opener) return { error: NO_FILE_MANAGER };
  return { program: opener, args: [dirname(absPath)], ignoreExit: false };
}

export function revealProblem(command: { program: string; ignoreExit: boolean }, result: LaunchResult): string | null {
  if (!result.started) return `Couldn't start ${command.program}`;
  if (command.ignoreExit || result.code === null || result.code === 0) return null;
  return `The file manager failed (exit code ${result.code})`;
}

export async function revealWorkspaceEntry({
  root,
  path,
}: Rooted<RpcInput<typeof revealEntry>>): Promise<RpcOutput<typeof revealEntry>> {
  const target = await resolveReal(root, path);
  if (!(await lstatOrNull(target))) throw new Error(`${path || "The workspace"} no longer exists`);
  const command = revealCommand(process.platform, target, process.env);
  if ("error" in command) throw new Error(command.error);
  const problem = revealProblem(command, await launchDetached(command.program, command.args, { verbatim: command.verbatim }));
  if (problem) throw new Error(problem);
  return {};
}
