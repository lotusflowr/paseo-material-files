import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { Fragment, useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import {
  COMPACT_ITEM_HEIGHT,
  ITEM_HEIGHT,
  type MenuGroup,
  menuSize,
  PADDING,
  placeMenu,
  SEPARATOR_HEIGHT,
} from "./menu-layout";
import { contextMenuProps, onEscapeKey, onPressOutside } from "./web";

export type ContextMenuProps = {
  theme: PluginTheme;
  title: string;
  compact: boolean;
  point: { x: number; y: number };
  bounds: { width: number; height: number };
  groups: readonly MenuGroup[];
  onClose: () => void;
};

function Items({
  theme,
  groups,
  itemHeight,
  onClose,
}: Pick<ContextMenuProps, "theme" | "groups" | "onClose"> & { itemHeight: number }) {
  const shown = groups.filter((g) => g.length > 0);
  return (
    <>
      {shown.map((group, i) => (
        <Fragment key={group[0].id}>
          {i > 0 ? (
            <View style={{ height: 1, marginVertical: (SEPARATOR_HEIGHT - 1) / 2, backgroundColor: theme.colors.border }} />
          ) : null}
          {group.map((item) => {
            const color = item.danger ? theme.colors.statusDanger : theme.colors.foreground;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="menuitem"
                accessibilityLabel={item.label}
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  {
                    height: itemHeight,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    paddingHorizontal: 10,
                    borderRadius: 4,
                  },
                  pressed || hovered ? { backgroundColor: theme.colors.surface2 } : null,
                ]}
              >
                <Icon name={item.icon} size={14} color={item.danger ? color : theme.colors.foregroundMuted} />
                <Text style={{ color, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}

export function ContextMenu({ theme, title, compact, point, bounds, groups, onClose }: ContextMenuProps) {
  const menuRef = useRef<View>(null);
  useEffect(() => onEscapeKey(onClose), [onClose]);
  useEffect(() => (compact ? undefined : onPressOutside(() => menuRef.current, onClose)), [compact, onClose]);

  if (compact) {
    return (
      <Modal title={title} open onOpenChange={(open) => (open ? undefined : onClose())}>
        <Modal.Content contentContainerStyle={{ padding: 8, gap: 0 }}>
          <Items theme={theme} groups={groups} itemHeight={COMPACT_ITEM_HEIGHT} onClose={onClose} />
        </Modal.Content>
      </Modal>
    );
  }

  const size = menuSize(groups, bounds);
  const { left, top } = placeMenu(point, bounds, size);
  const items = <Items theme={theme} groups={groups} itemHeight={ITEM_HEIGHT} onClose={onClose} />;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 20 }}>
      <Pressable
        accessibilityLabel="Close menu"
        onPress={onClose}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        {...contextMenuProps(onClose)}
      />
      <View
        ref={menuRef}
        accessibilityRole="menu"
        accessibilityLabel={title}
        style={{
          position: "absolute",
          left,
          top,
          width: size.width,
          ...(size.scrolls ? { height: size.height } : null),
          padding: PADDING,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          shadowColor: theme.colors.foreground,
          shadowOpacity: 0.15,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
        }}
      >
        {size.scrolls ? <ScrollView style={{ flex: 1 }}>{items}</ScrollView> : items}
      </View>
    </View>
  );
}

export type DeleteDialogProps = {
  theme: PluginTheme;
  name: string;
  dir: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteDialog({ theme, name, dir, busy, onCancel, onConfirm }: DeleteDialogProps) {
  const button = { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 6 } as const;
  return (
    <Modal title={`Delete ${name}?`} open onOpenChange={(open) => (open || busy ? undefined : onCancel())}>
      <Modal.Content>
        <Text style={{ color: theme.colors.foreground, fontSize: 14 }}>
          {dir
            ? "This folder and everything in it will be deleted. This can't be undone."
            : "This can't be undone."}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            disabled={busy}
            onPress={onCancel}
            style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [button, { backgroundColor: hovered || pressed ? theme.colors.surface2 : theme.colors.surface1 }]}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${name}`}
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={onConfirm}
            style={[button, { backgroundColor: theme.colors.statusDanger, opacity: busy ? 0.6 : 1 }]}
          >
            <Text style={{ color: theme.colors.accentForeground, fontSize: 13 }}>Delete</Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}
