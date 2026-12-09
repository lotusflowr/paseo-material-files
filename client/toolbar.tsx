import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { SORT_LABELS, type SortOption } from "../shared/sort";
import { ToolButton } from "./tool-button";

export type ToolbarProps = {
  theme: PluginTheme;
  sort: SortOption;
  onCycleSort: () => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  showHidden: boolean;
  onToggleHidden: () => void;
  refreshing: boolean;
  onRefresh: () => void;
};

/** Paseo's Files toolbar: sort on the left; new file, new folder, hidden files and refresh on the right. */
export function Toolbar(props: ToolbarProps) {
  const { theme } = props;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: 10,
        paddingRight: 6,
        paddingVertical: 4,
        // Above the search box and the list, so a tooltip can hang over them.
        zIndex: 2,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Sort by ${SORT_LABELS[props.sort]}. Press to change.`}
        onPress={props.onCycleSort}
        style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
          { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6 },
          hovered || pressed ? { backgroundColor: theme.colors.surface1 } : null,
        ]}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{SORT_LABELS[props.sort]}</Text>
        <Icon name="ChevronDown" size={12} color={theme.colors.foregroundMuted} />
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <ToolButton theme={theme} icon="FilePlus" label="New file" onPress={props.onNewFile} />
        <ToolButton theme={theme} icon="FolderPlus" label="New folder" onPress={props.onNewFolder} />
        <ToolButton
          theme={theme}
          role="switch"
          icon={props.showHidden ? "Eye" : "EyeOff"}
          label={props.showHidden ? "Hide hidden files" : "Show hidden files"}
          selected={!props.showHidden}
          onPress={props.onToggleHidden}
        />
        <ToolButton
          theme={theme}
          icon="RotateCw"
          label={props.refreshing ? "Refreshing…" : "Refresh"}
          busy={props.refreshing}
          onPress={props.onRefresh}
        />
      </View>
    </View>
  );
}

export type SearchBoxProps = {
  theme: PluginTheme;
  value: string;
  onChange: (value: string) => void;
};

/** Paseo's "Search files" field: matches from the whole workspace replace the tree while it has text. */
export function SearchBox({ theme, value, onChange }: SearchBoxProps) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 32,
        paddingHorizontal: 10,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: theme.colors.border,
        zIndex: 1,
      }}
    >
      <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="Search files"
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel="Search files"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        onKeyPress={(e) => {
          if (e.nativeEvent.key === "Escape") onChange("");
        }}
        style={{ flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: 13, paddingVertical: 0 }}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={6}
          onPress={() => onChange("")}
        >
          <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}
