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
  /** Shown on hover (and after a long press on touch screens) and read by screen readers. */
  label: string;
  onPress: () => void;
  /** Drawn pressed in, like Paseo's toolbar toggles while they are on. */
  selected?: boolean;
  disabled?: boolean;
  busy?: boolean;
  role?: "button" | "switch";
};

/** An icon button with a small label under it on hover. Plugins get no tooltip component. */
export function ToolButton({
  theme,
  icon,
  label,
  onPress,
  selected = false,
  disabled = false,
  busy = false,
  role = "button",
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
        accessibilityRole={role}
        accessibilityState={role === "switch" ? { checked: selected, disabled: inactive } : { disabled: inactive, busy }}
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
            width: SIZE,
            height: SIZE,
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
            top: SIZE + 6,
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
