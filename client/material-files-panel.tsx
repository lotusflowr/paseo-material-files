import {
  type PluginWorkspacePanelProps,
  useRpc,
  useTabState,
  useWorkspace,
  useSettings,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { FlatList, Icon } from "@getpaseo/plugin/client/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { type Entry, listFolder } from "../shared/files";
import { type GitStatusCode, workspaceStatus } from "../shared/status";
import { DEFAULT_DISPLAY, type DisplaySettings, displaySettings } from "../shared/settings";
import { openFileLikePaseo } from "./open-file";

const ROW_HEIGHT = 24;
const INDENT = 12;
const ICON_SIZE = 16;
const REFRESH_MS = 4000;
const TOUCH_TOOLTIP_MS = 1500;

type ToolButtonProps = {
  theme: PluginWorkspacePanelProps["theme"];
  icon: string;
  /** Shown on hover (and on long press for touch), and read by screen readers. */
  tooltip: string;
  onPress: () => void;
  on?: boolean;
  disabled?: boolean;
  role?: "button" | "switch";
};

/** A toolbar icon button with a small label below it on hover; plugins get no tooltip component. */
function ToolButton({ theme, icon, tooltip, onPress, on = false, disabled = false, role = "button" }: ToolButtonProps) {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <View style={{ position: "relative" }}>
      <Pressable
        accessibilityRole={role}
        accessibilityState={role === "switch" ? { checked: on } : { disabled }}
        accessibilityLabel={tooltip}
        disabled={disabled}
        onPress={onPress}
        onHoverIn={() => setShown(true)}
        onHoverOut={() => setShown(false)}
        onLongPress={() => {
          setShown(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setShown(false), TOUCH_TOOLTIP_MS);
        }}
        style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
          { width: 26, height: 26, borderRadius: 6, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1 },
          on || pressed ? { backgroundColor: theme.colors.surface2 } : hovered ? { backgroundColor: theme.colors.surface1 } : null,
        ]}
      >
        <Icon name={icon} size={15} color={on ? theme.colors.foreground : theme.colors.foregroundMuted} />
      </Pressable>
      {shown ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 30,
            right: 0,
            zIndex: 10,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface2,
          }}
        >
          <Text style={{ color: theme.colors.foreground, fontSize: 12 }} numberOfLines={1}>
            {tooltip}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

// hideIgnored is optional so tabs saved before it existed keep their expanded folders.
const stateSchema = z.object({ expanded: z.array(z.string()), hideIgnored: z.boolean().optional() });
type PanelState = z.infer<typeof stateSchema>;
const DEFAULT_STATE: PanelState = { expanded: [] };

type Listing = {
  entries: Entry[];
  icons: Record<string, string>;
  light: Record<string, string>;
  truncated: boolean;
};

/** Relative luminance of a "#rgb", "#rrggbb" or "rgb(a)(…)" color; null if unparseable. */
function luminance(color: string): number | null {
  let rgb: number[] | null = null;
  const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else {
    const fn = color.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (fn) rgb = [fn[1], fn[2], fn[3]].map(Number);
  }
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

type Row =
  | { kind: "entry"; path: string; entry: Entry; depth: number; open: boolean; svg: string | undefined }
  | { kind: "note"; path: string; depth: number; text: string };

function join(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

/** Normalizes a file panel's path param to a workspace-relative "/" path, or null. */
function relativeTo(root: string | null, path: string): string | null {
  const p = path.replace(/\\/g, "/");
  if (!root) return p;
  const r = root.replace(/\\/g, "/").replace(/\/+$/, "");
  if (p.toLowerCase().startsWith(`${r.toLowerCase()}/`)) return p.slice(r.length + 1);
  return /^([a-zA-Z]:)?\//.test(p) ? null : p.replace(/^\.\//, "");
}

export function MaterialFilesPanel({ workspaceId, theme, tab }: PluginWorkspacePanelProps) {
  const directory = useWorkspace(workspaceId, (w) => w.directory) ?? null;
  const layout = useWorkspaceLayout(workspaceId);
  const activeFile = useWorkspaceLayout(workspaceId, (state) => {
    const focused = state.tabs.find((t) => t.id === state.focusedTabId);
    return focused?.panelId === "paseo/file" ? String(focused.params.path ?? "") : null;
  });
  const activePath = activeFile ? relativeTo(directory, activeFile) : null;

  const [state, setState] = useTabState(tab, stateSchema, DEFAULT_STATE);
  const hideIgnored = state.hideIgnored === true;
  const isLight = (luminance(theme.colors.surface0) ?? 0) > 0.5;
  const expanded = useMemo(() => new Set(state.expanded), [state.expanded]);
  const list = useRpc(listFolder);
  const settings = useSettings(displaySettings);
  const display = settings.status === "ready" ? (settings.values as DisplaySettings) : DEFAULT_DISPLAY;
  const dimOpacity = display.dimIgnored ? 1 - display.dimStrength / 100 : 1;

  const getStatus = useRpc(workspaceStatus);
  const status = useQuery({
    queryKey: ["material-files-status", directory],
    queryFn: () => getStatus({ root: directory as string }),
    enabled: directory != null && display.gitStatus,
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS / 2,
  });
  const statusColor = (code: GitStatusCode): string =>
    code === "M" ? theme.colors.statusWarning : code === "C" || code === "D" ? theme.colors.statusDanger : theme.colors.statusSuccess;
  const statusOf = (path: string, dir: boolean): GitStatusCode | undefined => {
    if (!display.gitStatus || !status.data?.repo) return undefined;
    return dir ? status.data.folders[path] : status.data.files[path];
  };

  // The root plus every expanded folder. A folder under a collapsed parent stays expanded in
  // state but is not fetched until it is visible again.
  const folders = useMemo(() => ["", ...state.expanded], [state.expanded]);
  const results = useQueries({
    queries: folders.map((path) => ({
      queryKey: ["material-files", directory, path],
      queryFn: () => list({ root: directory as string, path }),
      enabled: directory != null,
      refetchInterval: REFRESH_MS,
      staleTime: REFRESH_MS / 2,
    })),
  });
  const byPath = new Map<string, { data?: Listing; error: unknown; loading: boolean }>();
  folders.forEach((path, i) => {
    const r = results[i];
    byPath.set(path, { data: r?.data, error: r?.error, loading: r?.isLoading ?? true });
  });

  // Rebuilt each render: a few hundred visible rows at most, and nothing here can go stale.
  const rows: Row[] = [];
  {
    const out = rows;
    const walk = (path: string, depth: number) => {
      const folder = byPath.get(path);
      if (!folder?.data) {
        if (folder?.error) {
          out.push({ kind: "note", path: `${path}#error`, depth, text: String((folder.error as Error)?.message ?? folder.error) });
        } else if (folder?.loading) {
          out.push({ kind: "note", path: `${path}#loading`, depth, text: "Loading…" });
        }
        return;
      }
      for (const entry of folder.data.entries) {
        if (hideIgnored && entry.ignored) continue;
        const child = join(path, entry.name);
        const open = entry.dir && expanded.has(child);
        const dark = open ? (entry.iconOpen ?? entry.icon) : entry.icon;
        const key = (isLight && folder.data.light[dark]) || dark;
        out.push({ kind: "entry", path: child, entry, depth, open, svg: folder.data.icons[key] });
        if (open) walk(child, depth + 1);
      }
      if (folder.data.truncated) {
        out.push({ kind: "note", path: `${path}#truncated`, depth, text: "Only the first 5000 entries are shown" });
      }
    };
    walk("", 0);
  }

  const toggle = useCallback(
    (path: string) => {
      const next = expanded.has(path)
        ? state.expanded.filter((p) => p !== path && !p.startsWith(`${path}/`))
        : [...state.expanded, path];
      setState({ ...state, expanded: next });
    },
    [expanded, state, setState],
  );

  const openFile = useCallback(
    (path: string) => {
      try {
        openFileLikePaseo(layout, path, (a, b) => relativeTo(directory, a) === b);
      } catch (error) {
        console.error("[material-files] could not open", path, error);
      }
    },
    [layout, directory],
  );

  const styles = useMemo(
    () => ({
      root: { flex: 1, backgroundColor: theme.colors.surface0 },
      row: { height: ROW_HEIGHT, flexDirection: "row" as const, alignItems: "center" as const, paddingRight: 8 },
      active: { backgroundColor: theme.colors.surface2 },
      chevron: { width: 16, alignItems: "center" as const, justifyContent: "center" as const },
      name: { color: theme.colors.foreground, fontSize: 13, marginLeft: 6, flexShrink: 1 },
      note: { color: theme.colors.foregroundMuted, fontSize: 12, fontStyle: "italic" as const },
      empty: { color: theme.colors.foregroundMuted, fontSize: 13, padding: 12 },
      toolbar: {
        flexDirection: "row" as const,
        justifyContent: "flex-end" as const,
        gap: 2,
        paddingHorizontal: 6,
        paddingVertical: 4,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
        // Above the list, so a tooltip can hang over its first rows.
        zIndex: 1,
      },
    }),
    [theme],
  );

  if (!directory) {
    return (
      <View style={styles.root}>
        <Text style={styles.empty}>This workspace has no folder.</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <ToolButton
          theme={theme}
          role="switch"
          on={hideIgnored}
          icon={hideIgnored ? "EyeOff" : "Eye"}
          tooltip={hideIgnored ? "Show gitignored files" : "Hide gitignored files"}
          onPress={() => setState({ ...state, hideIgnored: !hideIgnored })}
        />
        <ToolButton
          theme={theme}
          icon="ChevronsDownUp"
          tooltip="Collapse all folders"
          disabled={state.expanded.length === 0}
          onPress={() => setState({ ...state, expanded: [] })}
        />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.path}
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
        contentContainerStyle={{ paddingVertical: 4 }}
        renderItem={({ item: row }) => {
          const paddingLeft = 6 + row.depth * INDENT;
          if (row.kind === "note") {
            return (
              <View style={[styles.row, { paddingLeft: paddingLeft + 22 }]}>
                <Text style={styles.note} numberOfLines={1}>
                  {row.text}
                </Text>
              </View>
            );
          }
          const { entry } = row;
          const active = !entry.dir && activePath === row.path;
          const code = statusOf(row.path, entry.dir);
          const color = code ? statusColor(code) : undefined;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={entry.dir ? `${row.open ? "Collapse" : "Expand"} ${entry.name}` : `Open ${entry.name}`}
              onPress={() => (entry.dir ? toggle(row.path) : openFile(row.path))}
              style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                styles.row,
                { paddingLeft },
                active || pressed ? styles.active : hovered ? { backgroundColor: theme.colors.surface1 } : null,
                entry.ignored && display.dimTarget === "row" ? { opacity: dimOpacity } : null,
              ]}
            >
              <View style={styles.chevron}>
                {entry.dir ? (
                  <Icon
                    name={row.open ? "ChevronDown" : "ChevronRight"}
                    size={14}
                    color={theme.colors.foregroundMuted}
                  />
                ) : null}
              </View>
              <View style={{ marginLeft: 2, width: ICON_SIZE, height: ICON_SIZE }}>
                {row.svg ? <Icon icon={{ svg: row.svg }} size={ICON_SIZE} /> : null}
              </View>
              <Text
                style={[
                  styles.name,
                  color ? { color } : null,
                  entry.ignored && display.dimTarget === "name" ? { opacity: dimOpacity } : null,
                ]}
                numberOfLines={1}
              >
                {entry.name}
              </Text>
              {code ? (
                <View style={{ flex: 1, alignItems: "flex-end", paddingLeft: 6 }}>
                  {entry.dir ? (
                    <View
                      accessibilityLabel="Contains changes"
                      style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }}
                    />
                  ) : display.gitStatusLetters ? (
                    <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{code}</Text>
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}
