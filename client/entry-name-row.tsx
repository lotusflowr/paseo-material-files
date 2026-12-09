import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import { initialSelection } from "./rows";

export type EntryNameRowProps = {
  theme: PluginTheme;
  svg?: string;
  rowHeight: number;
  paddingLeft: number;
  initialName?: string;
  dir: boolean;
  placeholder: string;
  label: string;
  busy: boolean;
  validate: (name: string) => string | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
};

export function EntryNameRow({
  theme,
  svg,
  rowHeight,
  paddingLeft,
  initialName = "",
  dir,
  placeholder,
  label,
  busy,
  validate,
  onSubmit,
  onCancel,
}: EntryNameRowProps) {
  const [name, setName] = useState(initialName);
  const [selection, setSelection] = useState(() => initialSelection(initialName, dir));
  const problem = name ? validate(name) : null;
  const submit = () => {
    if (busy) return;
    if (!name.trim() || name === initialName) return onCancel();
    if (!problem) onSubmit(name);
  };
  return (
    <View>
      <View style={{ height: rowHeight, flexDirection: "row", alignItems: "center", paddingLeft, paddingRight: 8 }}>
        <View style={{ width: 16, height: 16 }}>{svg ? <Icon icon={{ svg }} size={16} /> : null}</View>
        <TextInput
          autoFocus
          value={name}
          onChangeText={(text) => {
            setSelection(undefined);
            setName(text);
          }}
          selection={selection}
          onSelectionChange={() => setSelection(undefined)}
          editable={!busy}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.foregroundMuted}
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          onSubmitEditing={submit}
          onBlur={() => {
            if ((!name.trim() || name === initialName) && !busy) onCancel();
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
        <Text
          style={{ color: theme.colors.statusDanger, fontSize: 12, paddingLeft: paddingLeft + 22, paddingRight: 8, paddingBottom: 4 }}
        >
          {problem}
        </Text>
      ) : null}
    </View>
  );
}
