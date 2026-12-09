import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

const SIZE = 26;
const ICON_SIZE = 15;
const TOUCH_TOOLTIP_MS = 1500;

export type ToolButtonProps = {
  theme: PluginTheme;
  icon: string;
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  busy?: boolean;
  size?: number;
};

export function ToolButton({
  theme,
  icon,
  label,
  onPress,
  selected = false,
  disabled = false,
  busy = false,
  size = SIZE,
}: ToolButtonProps) {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const inactive = disabled || busy;
  return (
    <View style={{ position: "relative" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected, disabled: inactive, busy }}
        accessibilityLabel={label}
        disabled={inactive}
        hitSlop={4}
        onPress={onPress}
        onHoverIn={() => setShown(true)}
        onHoverOut={() => setShown(false)}
        onLongPress={() => {
          setShown(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setShown(false), TOUCH_TOOLTIP_MS);
        }}
        style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
          {
            width: size,
            height: size,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            opacity: disabled ? 0.4 : 1,
          },
          selected || pressed
            ? { backgroundColor: theme.colors.surface2 }
            : hovered && !inactive
              ? { backgroundColor: theme.colors.surface1 }
              : null,
        ]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
        ) : (
          <Icon name={icon} size={ICON_SIZE} color={selected ? theme.colors.foreground : theme.colors.foregroundMuted} />
        )}
      </Pressable>
      {shown ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: size + 6,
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
            {label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
