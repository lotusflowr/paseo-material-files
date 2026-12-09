import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { createEntry } from "../shared/files";
import { validateNewEntryName } from "../shared/paths";
import { clearSearchCache } from "./search";
import { resolveInside } from "./workspace";

export async function createWorkspaceEntry({
  root,
  path,
  dir,
}: RpcInput<typeof createEntry>): Promise<RpcOutput<typeof createEntry>> {
  const problem = validateNewEntryName(path);
  if (problem) throw new Error(problem);
  const target = resolveInside(root, path);
  try {
    await mkdir(dirname(target), { recursive: true });
    // Neither call replaces something that already exists.
    if (dir) await mkdir(target);
    else await writeFile(target, "", { flag: "wx" });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EEXIST") throw new Error(`${path} already exists`);
    if (code === "ENOTDIR") throw new Error(`A file is in the way of ${path}`);
    if (code === "EACCES" || code === "EPERM") throw new Error(`No permission to create ${path}`);
    throw error;
  }
  clearSearchCache();
  return { path };
}
