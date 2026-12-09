import type { Entry, IconPayload } from "../shared/files";
import { baseName, isHiddenPath, joinPath, parentOf } from "../shared/paths";
import { type SortOption, sortEntries } from "../shared/sort";

export type Listing = { entries: Entry[]; truncated: boolean };

export type FolderState = { data?: Listing; error?: unknown; loading: boolean };

export type Row =
  | { kind: "entry"; key: string; path: string; entry: Entry; depth: number; open: boolean; svg?: string }
  | { kind: "note"; key: string; depth: number; text: string; tone: "muted" | "error" };

export type RowOptions = {
  expanded: ReadonlySet<string>;
  sort: SortOption;
  showHidden: boolean;
  hideIgnored: boolean;
  light: boolean;
  maxEntries: number;
  icons: IconPayload;
};

export function pickSvg(payload: IconPayload, key: string, light: boolean): string | undefined {
  const twin = light ? payload.light[key] : undefined;
  return (twin && payload.icons[twin]) || payload.icons[key];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function buildRows(folders: ReadonlyMap<string, FolderState>, options: RowOptions): Row[] {
  const rows: Row[] = [];
  const walk = (path: string, depth: number) => {
    const folder = folders.get(path);
    if (!folder?.data) {
      if (folder?.error) {
        rows.push({ kind: "note", key: `${path}#error`, depth, text: errorText(folder.error), tone: "error" });
      } else if (folder?.loading) {
        rows.push({ kind: "note", key: `${path}#loading`, depth, text: "Loading…", tone: "muted" });
      }
      return;
    }
    const visible = folder.data.entries.filter(
      (e) => (options.showHidden || !e.name.startsWith(".")) && !(options.hideIgnored && e.ignored),
    );
    if (path === "" && visible.length === 0) {
      const text = folder.data.entries.length === 0 ? "No files" : "No visible files";
      rows.push({ kind: "note", key: "#empty", depth, text, tone: "muted" });
    }
    for (const entry of sortEntries(visible, options.sort)) {
      const child = joinPath(path, entry.name);
      const open = entry.dir && options.expanded.has(child);
      const key = open ? (entry.iconOpen ?? entry.icon) : entry.icon;
      rows.push({
        kind: "entry",
        key: child,
        path: child,
        entry,
        depth,
        open,
        svg: pickSvg(options.icons, key, options.light),
      });
      if (open) walk(child, depth + 1);
    }
    if (folder.data.truncated) {
      rows.push({
        kind: "note",
        key: `${path}#truncated`,
        depth,
        text: `Only the first ${options.maxEntries} entries are shown`,
        tone: "muted",
      });
    }
  };
  walk("", 0);
  return rows;
}

export function pruneExpanded(
  expanded: readonly string[],
  folders: ReadonlyMap<string, FolderState>,
  showHidden: boolean,
): readonly string[] {
  const kept = expanded.filter((path) => {
    if (!showHidden && isHiddenPath(path)) return false;
    const parent = folders.get(parentOf(path));
    if (!parent?.data || parent.error || parent.loading) return true;
    const name = baseName(path);
    return parent.data.entries.some((e) => e.dir && e.name === name);
  });
  return kept.length === expanded.length ? expanded : kept;
}
