import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import { validateNewEntryName } from "../shared/paths";

export type NewEntryRowProps = {
  theme: PluginTheme;
  dir: boolean;
  /** The SVG of a plain file or folder icon, for the row being typed. */
  svg?: string;
  rowHeight: number;
  busy: boolean;
  onSubmit: (name: string) => void;
  onCancel: () => void;
};

/** The name box Paseo shows at the top of the tree for New file / New folder. */
export function NewEntryRow({ theme, dir, svg, rowHeight, busy, onSubmit, onCancel }: NewEntryRowProps) {
  const [name, setName] = useState("");
  const problem = name ? validateNewEntryName(name) : null;
  const submit = () => {
    if (busy) return;
    if (!name.trim()) return onCancel();
    if (!problem) onSubmit(name);
  };
  return (
    <View>
      <View style={{ height: rowHeight, flexDirection: "row", alignItems: "center", paddingLeft: 24, paddingRight: 8 }}>
        <View style={{ width: 16, height: 16 }}>{svg ? <Icon icon={{ svg }} size={16} /> : null}</View>
        <TextInput
          autoFocus
          value={name}
          onChangeText={setName}
          editable={!busy}
          placeholder={dir ? "Folder name" : "File name"}
          placeholderTextColor={theme.colors.foregroundMuted}
          accessibilityLabel={dir ? "New folder name" : "New file name"}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          onSubmitEditing={submit}
          onBlur={() => {
            if (!name.trim() && !busy) onCancel();
          }}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === "Escape") onCancel();
          }}
          style={{
            flex: 1,
            minWidth: 0,
            marginLeft: 6,
            paddingVertical: 1,
            paddingHorizontal: 4,
            fontSize: 13,
            color: theme.colors.foreground,
            borderWidth: 1,
            borderRadius: 4,
            borderColor: problem ? theme.colors.statusDanger : theme.colors.accent,
          }}
        />
      </View>
      {problem ? (
        <Text style={{ color: theme.colors.statusDanger, fontSize: 12, paddingLeft: 46, paddingRight: 8, paddingBottom: 4 }}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}
