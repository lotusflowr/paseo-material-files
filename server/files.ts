import { lstat, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type Entry, type listFolder, PLAIN_FILE_ICON, PLAIN_FOLDER_ICON } from "../shared/files";
import { ignoredNames } from "./git";
import { fileIcon, folderIcons, iconPayload } from "./icons";
import { resolveInside } from "./workspace";

export const MAX_ENTRIES = 5000;
/** Never listed: git's own database. */
const ALWAYS_HIDDEN = new Set([".git"]);

type Found = { name: string; dir: boolean; modified: number; size: number };

async function describe(folder: string, name: string, direntDir: boolean, symlink: boolean): Promise<Found> {
  const full = join(folder, name);
  // A symlink takes the type of what it points to; a broken one shows as a file.
  const info = await stat(full).catch(() => (symlink ? lstat(full).catch(() => null) : null));
  const dir = info ? info.isDirectory() : direntDir;
  return { name, dir, modified: info?.mtimeMs ?? 0, size: dir ? 0 : (info?.size ?? 0) };
}

export async function listWorkspaceFolder({
  root,
  path,
}: RpcInput<typeof listFolder>): Promise<RpcOutput<typeof listFolder>> {
  const folder = resolveInside(root, path);
  const dirents = (await readdir(folder, { withFileTypes: true })).filter((d) => !ALWAYS_HIDDEN.has(d.name));
  const truncated = dirents.length > MAX_ENTRIES;
  const found = await Promise.all(
    dirents.slice(0, MAX_ENTRIES).map((d) => describe(folder, d.name, d.isDirectory(), d.isSymbolicLink())),
  );
  const ignored = await ignoredNames(folder, found);
  const entries: Entry[] = found.map((f) => ({
    ...f,
    ignored: ignored.has(f.name),
    ...(f.dir ? folderIcons(f.name) : { icon: fileIcon(f.name) }),
  }));
  return {
    entries,
    truncated,
    ...iconPayload([PLAIN_FILE_ICON, PLAIN_FOLDER_ICON, ...entries.flatMap((e) => [e.icon, e.iconOpen])]),
  };
}
