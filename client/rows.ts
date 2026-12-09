import { type Entry, type IconPayload, PLAIN_FILE_ICON, PLAIN_FOLDER_ICON } from "../shared/files";
import { baseName, isHiddenPath, joinPath, parentOf } from "../shared/paths";
import { type SortOption, sortEntries } from "../shared/sort";

export type Listing = { entries: Entry[]; truncated: boolean };

export type FolderState = { data?: Listing; error?: unknown; loading: boolean };

export function folderState(
  query: { data?: unknown; error?: unknown; isLoading: boolean; isFetching: boolean } | undefined,
): FolderState {
  if (!query) return { loading: true };
  return {
    data: query.data as Listing | undefined,
    error: query.error ?? undefined,
    loading: query.isLoading || query.isFetching,
  };
}

export type Draft = { kind: "new"; parent: string; dir: boolean } | { kind: "rename"; path: string };

export type Row =
  | { kind: "entry"; key: string; path: string; entry: Entry; depth: number; open: boolean; svg?: string }
  | { kind: "note"; key: string; depth: number; text: string; tone: "muted" | "error" }
  | { kind: "draft"; key: string; depth: number; draft: Draft; entry?: Entry; svg?: string };

export type RowOptions = {
  expanded: ReadonlySet<string>;
  sort: SortOption;
  showHidden: boolean;
  hideIgnored: boolean;
  light: boolean;
  maxEntries: number;
  icons: IconPayload;
  draft?: Draft | null;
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
  const { draft } = options;
  const walk = (path: string, depth: number) => {
    const folder = folders.get(path);
    if (draft?.kind === "new" && draft.parent === path) {
      const svg = pickSvg(options.icons, draft.dir ? PLAIN_FOLDER_ICON : PLAIN_FILE_ICON, options.light);
      rows.push({ kind: "draft", key: `${path}#new`, depth, draft, svg });
    }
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
    if (path === "" && visible.length === 0 && draft?.kind !== "new") {
      const text = folder.data.entries.length === 0 ? "No files" : "No visible files";
      rows.push({ kind: "note", key: "#empty", depth, text, tone: "muted" });
    }
    for (const entry of sortEntries(visible, options.sort)) {
      const child = joinPath(path, entry.name);
      const open = entry.dir && options.expanded.has(child);
      const key = open ? (entry.iconOpen ?? entry.icon) : entry.icon;
      const svg = pickSvg(options.icons, key, options.light);
      if (draft?.kind === "rename" && draft.path === child) {
        rows.push({ kind: "draft", key: `${child}#rename`, depth, draft, entry, svg });
        if (open) walk(child, depth + 1);
        continue;
      }
      rows.push({
        kind: "entry",
        key: child,
        path: child,
        entry,
        depth,
        open,
        svg,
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

export function initialSelection(name: string, dir: boolean): { start: number; end: number } | undefined {
  if (!name) return undefined;
  const dot = name.lastIndexOf(".");
  return { start: 0, end: !dir && dot > 0 ? dot : name.length };
}

function listed(folders: ReadonlyMap<string, FolderState>, path: string): Listing | null {
  const folder = folders.get(parentOf(path));
  return folder?.data && !folder.error && !folder.loading ? folder.data : null;
}

export function isDraftValid(draft: Draft, folders: ReadonlyMap<string, FolderState>): boolean {
  const path = draft.kind === "rename" ? draft.path : draft.parent;
  if (path === "") return true;
  const parent = listed(folders, path);
  const name = baseName(path);
  return !parent || parent.entries.some((e) => e.name === name && (draft.kind === "rename" || e.dir));
}
