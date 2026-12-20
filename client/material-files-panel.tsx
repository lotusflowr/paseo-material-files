import type { PluginTheme } from "@getpaseo/plugin";
import {
  openExternalUrl,
  type PluginWorkspacePanelProps,
  useRpc,
  useSettings,
  useTabState,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type GestureResponderEvent, Pressable, Text, View } from "react-native";
import { z } from "zod";
import {
  createEntry,
  deleteEntry,
  duplicateEntry,
  hostInfo,
  listFolder,
  PLAIN_FILE_ICON,
  PLAIN_FOLDER_ICON,
  renameEntry,
  revealEntry,
  searchFiles,
} from "../shared/files";
import {
  absolutePath,
  ancestorsOf,
  baseName,
  joinPath,
  parentOf,
  renamePrefix,
  toWorkspacePath,
  validateNewEntryName,
  vscodeFileUrl,
} from "../shared/paths";
import { DEFAULT_DISPLAY, type DisplaySettings, displaySettings } from "../shared/settings";
import { nextSort, SORT_OPTIONS } from "../shared/sort";
import { ContextMenu, DeleteDialog } from "./context-menu";
import { EntryNameRow } from "./entry-name-row";
import { iconCache, useIcons } from "./icons";
import type { MenuGroup, MenuItem } from "./menu-layout";
import { openFileLikePaseo } from "./open-file";
import {
  buildRows,
  type Draft,
  folderState,
  type FolderState,
  isDraftValid,
  pickSvg,
  pruneExpanded,
  type Row,
} from "./rows";
import { isLightBackground } from "./theme";
import { SearchBox, Toolbar } from "./toolbar";
import { contextMenuProps, type MenuPoint, prefersFilesOnSide } from "./web";

const ROW_HEIGHT = 24;
const COMPACT_ROW_HEIGHT = 32;
const BUTTON_SIZE = 26;
const COMPACT_BUTTON_SIZE = 36;
const INDENT = 12;
const ICON_SIZE = 16;
const REFRESH_MS = 10_000;
const SEARCH_DEBOUNCE_MS = 100;
const MAX_ENTRIES = 5000;

const stateSchema = z.object({
  expanded: z.array(z.string()),
  showHidden: z.boolean().optional(),
  sort: z.enum(SORT_OPTIONS).optional(),
});
type PanelState = z.infer<typeof stateSchema>;
const DEFAULT_STATE: PanelState = { expanded: [] };

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function validateRename(name: string): string | null {
  return name.includes("/") ? "A name can't contain /" : validateNewEntryName(name);
}

type MenuTarget = { kind: "entry"; path: string; dir: boolean; outsideLink?: boolean } | { kind: "empty" };
type OpenMenu = { target: MenuTarget; point: MenuPoint };

function useHostInfo() {
  const describe = useRpc(hostInfo);
  return useQuery({
    queryKey: ["material-files", "host"],
    queryFn: () => describe({}),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  }).data;
}

export function MaterialFilesPanel({ workspaceId, theme, tab, layout: hostLayout, navigation }: PluginWorkspacePanelProps) {
  const rowHeight = hostLayout.compact ? COMPACT_ROW_HEIGHT : ROW_HEIGHT;
  const directory = useWorkspace(workspaceId, (w) => w.directory) || null;
  const layout = useWorkspaceLayout(workspaceId);
  const activeFile = useWorkspaceLayout(workspaceId, (state) => {
    const focused = state.tabs.find((t) => t.id === state.focusedTabId);
    return focused?.panelId === "paseo/file" && typeof focused.params.path === "string" ? focused.params.path : null;
  });
  const activePath = activeFile ? toWorkspacePath(directory, activeFile) : null;
  const toast = useToast();

  const [state, setState] = useTabState(tab, stateSchema, DEFAULT_STATE);
  const showHidden = state.showHidden !== false;
  const sort = state.sort ?? "name";
  const expanded = useMemo(() => new Set(state.expanded), [state.expanded]);
  const light = isLightBackground(theme.colors.surface0);

  const settings = useSettings(displaySettings);
  const display: DisplaySettings = settings.status === "ready" ? (settings.values as DisplaySettings) : DEFAULT_DISPLAY;
  const dimOpacity = display.dimIgnored ? 1 - display.dimStrength / 100 : 1;


  const list = useRpc(listFolder);
  const folders = useMemo(
    () => ["", ...state.expanded.filter((p) => ancestorsOf(p).every((a) => expanded.has(a)))],
    [state.expanded, expanded],
  );
  const listings = useQueries({
    queries: folders.map((path) => ({
      queryKey: ["material-files", "list", workspaceId, path],
      queryFn: () => list({ workspaceId, path }),
      enabled: directory != null,
      refetchInterval: REFRESH_MS,
      staleTime: REFRESH_MS / 2,
    })),
  });
  const folderStates = new Map<string, FolderState>();
  folders.forEach((path, i) => folderStates.set(path, folderState(listings[i])));
  const pruned = pruneExpanded(state.expanded, folderStates, showHidden);

  const iconKeys: (string | undefined)[] = [PLAIN_FILE_ICON, PLAIN_FOLDER_ICON];
  for (const f of folderStates.values()) for (const e of f.data?.entries ?? []) iconKeys.push(e.icon, e.iconOpen);

  const latest = useRef(state);
  latest.current = state;
  const update = useCallback(
    (patch: Partial<PanelState> | ((current: PanelState) => Partial<PanelState>)) => {
      const current = latest.current;
      const next = { ...current, ...(typeof patch === "function" ? patch(current) : patch) };
      latest.current = next;
      setState(next);
    },
    [setState],
  );

  useEffect(() => {
    if (pruned === state.expanded) return;
    update((current) => ({ expanded: [...pruneExpanded(current.expanded, folderStates, showHidden)] }));
  }, [pruned, state.expanded, folderStates, showHidden, update]);

  const toggleFolder = useCallback(
    (path: string) => {
      update((current) => ({
        expanded: current.expanded.includes(path)
          ? current.expanded.filter((p) => p !== path)
          : [...current.expanded, path],
      }));
    },
    [update],
  );

  const reveal = useCallback(
    (path: string) => {
      update((current) => {
        const next = new Set(current.expanded);
        for (const p of [...ancestorsOf(path), path]) next.add(p);
        return { expanded: [...next] };
      });
    },
    [update],
  );

  const openFile = useCallback(
    (path: string) => {
      try {
        openFileLikePaseo(layout, path, (a, b) => toWorkspacePath(directory, a) === b, prefersFilesOnSide());
      } catch (error) {
        toast.error(`Could not open ${path}: ${messageOf(error)}`);
      }
    },
    [layout, directory, toast],
  );
  const refuseOutsideLink = useCallback(
    (path: string) =>
      toast.show(`${baseName(path)} links outside the workspace or to nothing, so Paseo can't open it.`, {
        variant: "warning",
      }),
    [toast],
  );


  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounced(query.trim(), SEARCH_DEBOUNCE_MS);
  const searching = query.trim() !== "";
  const search = useRpc(searchFiles);
  const freshSearch = useRef(false);
  const results = useQuery({
    queryKey: ["material-files", "search", workspaceId, debouncedQuery, showHidden],
    queryFn: () => {
      const fresh = freshSearch.current;
      freshSearch.current = false;
      return search({ workspaceId, query: debouncedQuery, showHidden, fresh });
    },
    enabled: directory != null && debouncedQuery !== "",
    placeholderData: (previous) => previous,
  });
  for (const m of results.data?.matches ?? []) iconKeys.push(m.icon);
  useIcons(iconKeys);
  const icons = iconCache();
  const [draft, setDraft] = useState<Draft | null>(null);
  const rows = buildRows(folderStates, {
    expanded,
    sort,
    showHidden,
    hideIgnored: display.hideIgnored,
    light,
    maxEntries: MAX_ENTRIES,
    icons,
    draft,
  });

  useEffect(() => {
    if (draft && !isDraftValid(draft, folderStates)) setDraft(null);
  }, [draft, folderStates]);

  const refetchListings = () => Promise.all(listings.map((q) => q.refetch()));

  const create = useRpc(createEntry);
  const creating = useMutation({ mutationFn: create });
  const startNew = (parent: string, dir: boolean) => {
    setQuery("");
    if (parent) reveal(parent);
    setDraft({ kind: "new", parent, dir });
  };
  const submitNew = async (draftNew: Extract<Draft, { kind: "new" }>, name: string) => {
    try {
      const { path } = await creating.mutateAsync({ workspaceId, path: joinPath(draftNew.parent, name), dir: draftNew.dir });
      setDraft(null);
      const parent = parentOf(path);
      if (draftNew.dir) reveal(path);
      else if (parent) reveal(parent);
      await refetchListings();
      if (!draftNew.dir) openFile(path);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const [highlight, setHighlight] = useState<string | null>(null);
  const rename = useRpc(renameEntry);
  const renaming = useMutation({ mutationFn: rename });
  const submitRename = async (path: string, newName: string) => {
    try {
      const result = await renaming.mutateAsync({ workspaceId, path, newName });
      setDraft(null);
      update((current) => ({ expanded: current.expanded.map((p) => renamePrefix(p, path, result.path)) }));
      setHighlight((h) => (h === null ? h : renamePrefix(h, path, result.path)));
      await refetchListings();
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const duplicate = useRpc(duplicateEntry);
  const remove = useRpc(deleteEntry);
  const revealOnDaemon = useRpc(revealEntry);
  const host = useHostInfo();
  const [pendingDelete, setPendingDelete] = useState<{ path: string; dir: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const runAction = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      toast.error(messageOf(error));
    }
    await refetchListings();
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await remove({ workspaceId, path: pendingDelete.path });
      setPendingDelete(null);
      setHighlight(null);
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setDeleting(false);
    }
    await refetchListings();
  };

  const separator = host?.pathSeparator ?? (directory?.includes("\\") ? "\\" : "/");
  const absolute = (path: string) => absolutePath(directory ?? "", path, separator);
  const copy = async (text: string, what: string) => {
    try {
      await copyText(text);
      toast.show(`Copied ${what}`, { variant: "success" });
    } catch (error) {
      toast.error(`Could not copy: ${messageOf(error)}`);
    }
  };
  const openInVsCode = (path: string) => {
    openExternalUrl(vscodeFileUrl(absolute(path))).catch((error: unknown) =>
      toast.error(`Could not open VS Code: ${messageOf(error)}`),
    );
  };
  const revealPath = (path: string) => {
    revealOnDaemon({ workspaceId, path }).catch((error: unknown) => toast.error(messageOf(error)));
  };
  const openToSide = (path: string) => {
    try {
      layout.open({ panelId: "paseo/file", params: { path } }, { placement: { type: "beside" } });
    } catch (error) {
      toast.error(`Could not open ${path}: ${messageOf(error)}`);
    }
  };

  const desktop = navigation?.openBrowser !== undefined && !hostLayout.compact;
  const revealLabel = host?.revealLabel ?? "Reveal";

  const menuGroups = (target: MenuTarget): MenuGroup[] => {
    const item = (id: string, label: string, icon: string, onPress: () => void, danger = false): MenuItem => ({
      id,
      label,
      icon,
      onPress,
      danger,
    });
    const path = target.kind === "entry" ? target.path : "";
    const creation = [
      item("new-file", "New file", "FilePlus", () => startNew(path, false)),
      item("new-folder", "New folder", "FolderPlus", () => startNew(path, true)),
    ];
    const vscode = desktop ? [item("vscode", "Open in VS Code", "Code", () => openInVsCode(path))] : [];
    const revealItem = desktop ? [item("reveal", revealLabel, "FolderOpen", () => revealPath(path))] : [];
    const copyPath = item("copy-path", "Copy path", "Copy", () => void copy(absolute(path), "path"));
    if (target.kind === "empty") return [creation, vscode, [copyPath, ...revealItem]];
    const copyRelative = item("copy-relative", "Copy relative path", "ClipboardCopy", () => void copy(path, "relative path"));
    const rename = item("rename", "Rename", "Pencil", () => setDraft({ kind: "rename", path }));
    const danger = [item("delete", "Delete", "Trash2", () => setPendingDelete({ path, dir: target.dir }), true)];
    // The daemon refuses to open, reveal or duplicate through such a link.
    if (target.outsideLink) return [[copyPath, copyRelative], [rename], danger];
    const copies = [copyPath, copyRelative, ...revealItem];
    const edits = [
      rename,
      item("duplicate", "Duplicate", "CopyPlus", () =>
        void runAction(async () => setHighlight((await duplicate({ workspaceId, path })).path)),
      ),
    ];
    if (target.dir) return [creation, vscode, copies, edits, danger];
    return [[item("open-side", "Open to side", "Columns2", () => openToSide(path))], copies, edits, danger];
  };

  const rootRef = useRef<View>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const openMenu = (target: MenuTarget, point: MenuPoint) => {
    if (target.kind === "entry") setHighlight(target.path);
    const node = rootRef.current;
    if (!node) return setMenu({ target, point });
    node.measure((_x, _y, _w, _h, pageX, pageY) =>
      setMenu({ target, point: { x: point.x - (pageX ?? 0), y: point.y - (pageY ?? 0) } }),
    );
  };
  const closeMenu = useCallback(() => {
    setMenu(null);
    setHighlight(null);
  }, []);
  useEffect(() => {
    if (searching) closeMenu();
  }, [searching, closeMenu]);
  const pointOf = (event: GestureResponderEvent): MenuPoint => ({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });


  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      if (searching) freshSearch.current = true;
      await Promise.all([...listings.map((q) => q.refetch()), ...(searching ? [results.refetch()] : [])]);
    } finally {
      setRefreshing(false);
    }
  };


  const styles = useMemo(() => makeStyles(theme, rowHeight), [theme, rowHeight]);

  if (!directory) {
    return (
      <View style={styles.root} ref={rootRef}>
        <Text style={styles.empty}>This workspace has no folder.</Text>
      </View>
    );
  }

  const header = (
    <>
      <Toolbar
        theme={theme}
        sort={sort}
        onCycleSort={() => update({ sort: nextSort(sort) })}
        onNewFile={() => startNew("", false)}
        onNewFolder={() => startNew("", true)}
        showHidden={showHidden}
        onToggleHidden={() => update({ showHidden: !showHidden })}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        buttonSize={hostLayout.compact ? COMPACT_BUTTON_SIZE : BUTTON_SIZE}
      />
      <SearchBox theme={theme} value={query} onChange={setQuery} />
    </>
  );

  if (searching) {
    const data = results.data;
    const pending = !data || debouncedQuery !== query.trim();
    return (
      <View style={styles.root} ref={rootRef}>
        {header}
        {results.error && !pending ? (
          <Text style={[styles.note, styles.error, styles.padded]}>{messageOf(results.error)}</Text>
        ) : !data ? (
          <Text style={[styles.note, styles.padded]}>Searching…</Text>
        ) : data.matches.length === 0 ? (
          <Text style={[styles.note, styles.padded]}>{pending ? "Searching…" : "No matching files"}</Text>
        ) : (
          <FlatList
            data={data.matches}
            keyExtractor={(m) => `${m.dir ? "d" : "f"}:${m.path}`}
            getItemLayout={(_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
            contentContainerStyle={{ paddingVertical: 4 }}
            ListFooterComponent={
              data.truncated ? (
                <Text style={[styles.note, styles.padded]}>Only part of this workspace was searched.</Text>
              ) : null
            }
            renderItem={({ item: m }) => {
              const folder = parentOf(m.path);
              const svg = pickSvg(icons, m.icon, light);
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    m.dir
                      ? `Show folder ${m.path}`
                      : m.outsideLink
                        ? `${m.path}, link outside the workspace`
                        : `Open ${m.path}`
                  }
                  onPress={() => {
                    if (m.dir) {
                      setQuery("");
                      reveal(m.path);
                    } else if (m.outsideLink) {
                      refuseOutsideLink(m.path);
                    } else {
                      openFile(m.path);
                    }
                  }}
                  style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                    styles.row,
                    { paddingLeft: 10 },
                    pressed || (!m.dir && activePath === m.path)
                      ? styles.active
                      : hovered
                        ? styles.hovered
                        : null,
                  ]}
                >
                  <View style={styles.icon}>{svg ? <Icon icon={{ svg }} size={ICON_SIZE} /> : null}</View>
                  <Text style={[styles.name, m.outsideLink ? styles.linkName : null]} numberOfLines={1}>
                    {baseName(m.path)}
                  </Text>
                  {m.outsideLink ? <LinkMark theme={theme} /> : null}
                  {folder ? (
                    <Text style={styles.folder} numberOfLines={1}>
                      {folder}
                    </Text>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    );
  }

  const renderRow = ({ item: row }: { item: Row }) => {
    const paddingLeft = 6 + row.depth * INDENT;
    if (row.kind === "note") {
      return (
        <View style={[styles.row, { paddingLeft: paddingLeft + 22 }]}>
          <Text style={[styles.note, row.tone === "error" ? styles.error : null]} numberOfLines={1}>
            {row.text}
          </Text>
        </View>
      );
    }
    if (row.kind === "draft") {
      const { draft: rowDraft } = row;
      const busy = rowDraft.kind === "new" ? creating.isPending : renaming.isPending;
      const dir = rowDraft.kind === "new" ? rowDraft.dir : (row.entry?.dir ?? false);
      return (
        <EntryNameRow
          theme={theme}
          svg={row.svg}
          rowHeight={rowHeight}
          paddingLeft={paddingLeft + 18}
          initialName={rowDraft.kind === "rename" ? baseName(rowDraft.path) : ""}
          dir={dir}
          placeholder={dir ? "Folder name" : "File name"}
          label={rowDraft.kind === "rename" ? `New name for ${baseName(rowDraft.path)}` : dir ? "New folder name" : "New file name"}
          busy={busy}
          validate={rowDraft.kind === "rename" ? validateRename : validateNewEntryName}
          onSubmit={(name) =>
            void (rowDraft.kind === "new" ? submitNew(rowDraft, name) : submitRename(rowDraft.path, name))
          }
          onCancel={() => setDraft(null)}
        />
      );
    }
    const { entry } = row;
    const active = !entry.dir && activePath === row.path;
    const marked = highlight === row.path;
    const target: MenuTarget = { kind: "entry", path: row.path, dir: entry.dir, outsideLink: entry.outsideLink };
    const dimRow = entry.ignored && display.dimTarget === "row";
    const dimName = entry.ignored && display.dimTarget === "name";
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={entry.dir ? { expanded: row.open } : { selected: active }}
        accessibilityLabel={
          entry.dir
            ? `${row.open ? "Collapse" : "Expand"} folder ${entry.name}`
            : entry.outsideLink
              ? `${entry.name}, link outside the workspace`
              : `Open ${entry.name}`
        }
        onPress={() => {
          setHighlight(null);
          if (entry.dir) toggleFolder(row.path);
          else if (entry.outsideLink) refuseOutsideLink(row.path);
          else openFile(row.path);
        }}
        onLongPress={(event) => openMenu(target, pointOf(event))}
        {...contextMenuProps((point) => openMenu(target, point))}
        style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
          styles.row,
          { paddingLeft },
          active || pressed || marked ? styles.active : hovered ? styles.hovered : null,
          dimRow ? { opacity: dimOpacity } : null,
        ]}
      >
        <View style={styles.chevron}>
          {entry.dir ? (
            <Icon name={row.open ? "ChevronDown" : "ChevronRight"} size={14} color={theme.colors.foregroundMuted} />
          ) : null}
        </View>
        <View style={styles.icon}>{row.svg ? <Icon icon={{ svg: row.svg }} size={ICON_SIZE} /> : null}</View>
        <Text
          style={[styles.name, entry.outsideLink ? styles.linkName : null, dimName ? { opacity: dimOpacity } : null]}
          numberOfLines={1}
        >
          {entry.name}
        </Text>
        {entry.outsideLink ? <LinkMark theme={theme} /> : null}
      </Pressable>
    );
  };

  return (
    <View
      style={styles.root}
      ref={rootRef}
      onLayout={(event) => setBounds({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
    >
      {header}
      <View style={styles.list} {...contextMenuProps((point) => openMenu({ kind: "empty" }, point))}>
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          getItemLayout={draft ? undefined : (_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
          contentContainerStyle={{ paddingVertical: 4 }}
          keyboardShouldPersistTaps="handled"
          renderItem={renderRow}
        />
      </View>
      {menu ? (
        <ContextMenu
          theme={theme}
          title={menu.target.kind === "entry" ? baseName(menu.target.path) : "Workspace"}
          compact={hostLayout.compact}
          point={menu.point}
          bounds={bounds}
          groups={menuGroups(menu.target)}
          onClose={closeMenu}
        />
      ) : null}
      {pendingDelete ? (
        <DeleteDialog
          theme={theme}
          name={baseName(pendingDelete.path)}
          dir={pendingDelete.dir}
          busy={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
    </View>
  );
}

function LinkMark({ theme }: { theme: PluginTheme }) {
  return (
    <View style={{ marginLeft: 6 }}>
      <Icon name="Link" size={12} color={theme.colors.foregroundMuted} />
    </View>
  );
}

function makeStyles(theme: PluginTheme, rowHeight: number) {
  return {
    root: { flex: 1, backgroundColor: theme.colors.surface0 },
    list: { flex: 1, minHeight: 0 },
    row: { height: rowHeight, flexDirection: "row" as const, alignItems: "center" as const, paddingRight: 8 },
    active: { backgroundColor: theme.colors.surface2 },
    hovered: { backgroundColor: theme.colors.surface1 },
    chevron: { width: 16, alignItems: "center" as const, justifyContent: "center" as const },
    icon: { marginLeft: 2, width: ICON_SIZE, height: ICON_SIZE },
    name: { color: theme.colors.foreground, fontSize: 13, marginLeft: 6, flexShrink: 1 },
    linkName: { color: theme.colors.foregroundMuted, fontStyle: "italic" as const },
    folder: { color: theme.colors.foregroundMuted, fontSize: 12, marginLeft: 6, flexShrink: 2 },
    note: { color: theme.colors.foregroundMuted, fontSize: 12 },
    error: { color: theme.colors.statusDanger },
    padded: { paddingHorizontal: 12, paddingVertical: 8 },
    empty: { color: theme.colors.foregroundMuted, fontSize: 13, padding: 12 },
  };
}
