import { lstat, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { type Entry, type listFolder, PLAIN_FILE_ICON, PLAIN_FOLDER_ICON } from "../shared/files";
import { ignoredNames } from "./git";
import { fileIcon, folderIcons, iconPayload } from "./icons";
import { type Rooted, resolveReal } from "./workspace";

export const MAX_ENTRIES = 5000;
const ALWAYS_HIDDEN = new Set([".git"]);

type Found = { name: string; dir: boolean; modified: number; size: number };

async function describe(
  root: string,
  path: string,
  folder: string,
  name: string,
  direntDir: boolean,
  symlink: boolean,
): Promise<Found> {
  const full = join(folder, name);
  if (symlink && !(await resolveReal(root, path ? `${path}/${name}` : name).then(() => true, () => false))) {
    const link = await lstat(full).catch(() => null);
    return { name, dir: false, modified: link?.mtimeMs ?? 0, size: 0 };
  }
  const info = await (symlink ? stat(full) : lstat(full)).catch(() => null);
  const dir = info ? info.isDirectory() : direntDir;
  return { name, dir, modified: info?.mtimeMs ?? 0, size: dir ? 0 : (info?.size ?? 0) };
}

export async function listWorkspaceFolder({
  root,
  path,
}: Rooted<RpcInput<typeof listFolder>>): Promise<RpcOutput<typeof listFolder>> {
  const folder = await resolveReal(root, path);
  const dirents = (await readdir(folder, { withFileTypes: true })).filter((d) => !ALWAYS_HIDDEN.has(d.name));
  const truncated = dirents.length > MAX_ENTRIES;
  const found = await Promise.all(
    dirents.slice(0, MAX_ENTRIES).map((d) => describe(root, path, folder, d.name, d.isDirectory(), d.isSymbolicLink())),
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
