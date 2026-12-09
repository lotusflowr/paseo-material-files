import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginWorkspacePanelProps,
  useRpc,
  useSettings,
  useTabState,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { FlatList, Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { createEntry, listFolder, PLAIN_FILE_ICON, PLAIN_FOLDER_ICON, searchFiles } from "../shared/files";
import { ancestorsOf, baseName, parentOf, toWorkspacePath } from "../shared/paths";
import { DEFAULT_DISPLAY, type DisplaySettings, displaySettings } from "../shared/settings";
import { nextSort, SORT_OPTIONS } from "../shared/sort";
import { NewEntryRow } from "./new-entry-row";
import { openFileLikePaseo } from "./open-file";
import { iconCache, useIcons } from "./icons";
import { buildRows, type FolderState, type Listing, pickSvg, pruneExpanded, type Row } from "./rows";
import { isLightBackground } from "./theme";
import { SearchBox, Toolbar } from "./toolbar";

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

export function MaterialFilesPanel({ workspaceId, theme, tab, layout: hostLayout }: PluginWorkspacePanelProps) {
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
  folders.forEach((path, i) => {
    const q = listings[i];
    folderStates.set(path, { data: q?.data as Listing | undefined, error: q?.error ?? undefined, loading: q?.isLoading ?? true });
  });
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
        openFileLikePaseo(layout, path, (a, b) => toWorkspacePath(directory, a) === b);
      } catch (error) {
        toast.error(`Could not open ${path}: ${messageOf(error)}`);
      }
    },
    [layout, directory, toast],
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
  const rows = buildRows(folderStates, {
    expanded,
    sort,
    showHidden,
    hideIgnored: display.hideIgnored,
    light,
    maxEntries: MAX_ENTRIES,
    icons,
  });


  const [draft, setDraft] = useState<{ dir: boolean } | null>(null);
  const create = useRpc(createEntry);
  const creating = useMutation({ mutationFn: create });
  const startDraft = (dir: boolean) => {
    setQuery("");
    setDraft({ dir });
  };
  const submitDraft = async (name: string) => {
    if (!draft || !directory) return;
    try {
      const { path } = await creating.mutateAsync({ workspaceId, path: name, dir: draft.dir });
      setDraft(null);
      const parent = parentOf(path);
      if (draft.dir) reveal(path);
      else if (parent) reveal(parent);
      await Promise.all(listings.map((q) => q.refetch()));
      if (!draft.dir) openFile(path);
    } catch (error) {
      toast.error(messageOf(error));
    }
  };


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
      <View style={styles.root}>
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
        onNewFile={() => startDraft(false)}
        onNewFolder={() => startDraft(true)}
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
      <View style={styles.root}>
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
                  accessibilityLabel={m.dir ? `Show folder ${m.path}` : `Open ${m.path}`}
                  onPress={() => {
                    if (m.dir) {
                      setQuery("");
                      reveal(m.path);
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
                  <Text style={styles.name} numberOfLines={1}>
                    {baseName(m.path)}
                  </Text>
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
    const { entry } = row;
    const active = !entry.dir && activePath === row.path;
    const dimRow = entry.ignored && display.dimTarget === "row";
    const dimName = entry.ignored && display.dimTarget === "name";
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={entry.dir ? { expanded: row.open } : { selected: active }}
        accessibilityLabel={entry.dir ? `${row.open ? "Collapse" : "Expand"} folder ${entry.name}` : `Open ${entry.name}`}
        onPress={() => (entry.dir ? toggleFolder(row.path) : openFile(row.path))}
        style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
          styles.row,
          { paddingLeft },
          active || pressed ? styles.active : hovered ? styles.hovered : null,
          dimRow ? { opacity: dimOpacity } : null,
        ]}
      >
        <View style={styles.chevron}>
          {entry.dir ? (
            <Icon name={row.open ? "ChevronDown" : "ChevronRight"} size={14} color={theme.colors.foregroundMuted} />
          ) : null}
        </View>
        <View style={styles.icon}>{row.svg ? <Icon icon={{ svg: row.svg }} size={ICON_SIZE} /> : null}</View>
        <Text style={[styles.name, dimName ? { opacity: dimOpacity } : null]} numberOfLines={1}>
          {entry.name}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      {header}
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        getItemLayout={draft ? undefined : (_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
        contentContainerStyle={{ paddingVertical: 4 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          draft ? (
            <NewEntryRow
              theme={theme}
              dir={draft.dir}
              svg={pickSvg(icons, draft.dir ? PLAIN_FOLDER_ICON : PLAIN_FILE_ICON, light)}
              rowHeight={rowHeight}
              busy={creating.isPending}
              onSubmit={(name) => void submitDraft(name)}
              onCancel={() => setDraft(null)}
            />
          ) : null
        }
        renderItem={renderRow}
      />
    </View>
  );
}

function makeStyles(theme: PluginTheme, rowHeight: number) {
  return {
    root: { flex: 1, backgroundColor: theme.colors.surface0 },
    row: { height: rowHeight, flexDirection: "row" as const, alignItems: "center" as const, paddingRight: 8 },
    active: { backgroundColor: theme.colors.surface2 },
    hovered: { backgroundColor: theme.colors.surface1 },
    chevron: { width: 16, alignItems: "center" as const, justifyContent: "center" as const },
    icon: { marginLeft: 2, width: ICON_SIZE, height: ICON_SIZE },
    name: { color: theme.colors.foreground, fontSize: 13, marginLeft: 6, flexShrink: 1 },
    folder: { color: theme.colors.foregroundMuted, fontSize: 12, marginLeft: 6, flexShrink: 2 },
    note: { color: theme.colors.foregroundMuted, fontSize: 12 },
    error: { color: theme.colors.statusDanger },
    padded: { paddingHorizontal: 12, paddingVertical: 8 },
    empty: { color: theme.colors.foregroundMuted, fontSize: 13, padding: 12 },
  };
}
