import { isAbsolute, relative, resolve, sep } from "node:path";

/**
 * The absolute path of `path` (relative to `root`, "/" separators). Throws when it would leave the
 * workspace, so no RPC can read or write outside the folder Paseo gave the panel.
 */
export function resolveInside(root: string, path: string): string {
  if (!isAbsolute(root)) throw new Error("The workspace directory must be absolute");
  if (isAbsolute(path) || /^[a-zA-Z]:/.test(path)) throw new Error(`${path} is not relative to the workspace`);
  const base = resolve(root);
  const target = resolve(base, path);
  const rel = relative(base, target);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(`${path} is outside the workspace`);
  }
  return target;
}
