
export function joinPath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

export function parentOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function ancestorsOf(path: string): string[] {
  const out: string[] = [];
  for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1)) out.push(path.slice(0, i));
  return out;
}

export function isWithin(path: string, folder: string): boolean {
  return folder === "" || path === folder || path.startsWith(`${folder}/`);
}

export function isHiddenPath(path: string): boolean {
  return path.split("/").some((segment) => segment.startsWith(".") && segment !== "." && segment !== "..");
}

export function toWorkspacePath(root: string | null, path: string): string | null {
  const p = path.replace(/\\/g, "/");
  const absolute = /^([a-zA-Z]:)?\//.test(p);
  if (!absolute) return p.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  if (!root) return null;
  const r = root.replace(/\\/g, "/").replace(/\/+$/, "");
  const windows = /^[a-zA-Z]:/.test(r);
  const same = (a: string, b: string) => (windows ? a.toLowerCase() === b.toLowerCase() : a === b);
  if (same(p, r)) return "";
  const head = p.slice(0, r.length + 1);
  return same(head, `${r}/`) ? p.slice(r.length + 1) : null;
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function validateNewEntryName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name";
  if (trimmed !== name) return "Names can't start or end with a space";
  if (name.includes("\\")) return "Use / to separate folders";
  if (name.startsWith("/")) return "Use a name relative to the workspace";
  for (const segment of name.split("/")) {
    if (segment === "") return "A name can't contain an empty folder (//) or end with /";
    if (segment === "." || segment === "..") return "A name can't contain . or .. folders";
    if (/[<>:"|?*\u0000-\u001f]/.test(segment)) return 'A name can\'t contain < > : " | ? * or control characters';
    if (WINDOWS_RESERVED.test(segment)) return `${segment} is a reserved name on Windows`;
    if (/[. ]$/.test(segment)) return "A name can't end with a dot or a space";
  }
  return null;
}

export function absolutePath(directory: string, path: string, separator: string): string {
  if (!path) return directory;
  const base = directory.replace(/[\\/]+$/, "");
  return `${base}${separator}${path.split("/").join(separator)}`;
}

const encodeSegments = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export function vscodeFileUrl(absPath: string): string {
  const windows = /^[a-zA-Z]:([\\/]|$)/.test(absPath) || absPath.startsWith("\\\\");
  const p = windows ? absPath.replace(/\\/g, "/") : absPath;
  if (p.startsWith("//")) return `vscode://file//${encodeSegments(p.slice(2))}`;
  const drive = /^([a-zA-Z]):(\/.*)?$/.exec(p);
  if (drive) return `vscode://file/${drive[1]}:${encodeSegments(drive[2] ?? "/")}`;
  return `vscode://file${encodeSegments(p)}`;
}

export function renamePrefix(path: string, from: string, to: string): string {
  if (path === from) return to;
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path;
}
