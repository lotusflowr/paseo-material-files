import { Platform } from "react-native";

declare const localStorage: { getItem(key: string): string | null } | undefined;

// CAVEAT: no plugin API for Open location; reads Paseo's private settings record, false if it changes.
export function prefersFilesOnSide(): boolean {
  if (Platform.OS !== "web") return false;
  for (const key of ["@paseo:app-settings", "@paseo:settings"]) {
    try {
      const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
      if (!raw) continue;
      const settings = JSON.parse(raw) as { openInSidePane?: { explorerFiles?: unknown } };
      return settings.openInSidePane?.explorerFiles === true;
    } catch {}
  }
  return false;
}

declare const document:
  | {
      addEventListener(type: "keydown", listener: (event: { key: string }) => void): void;
      removeEventListener(type: "keydown", listener: (event: { key: string }) => void): void;
      addEventListener(type: "pointerdown", listener: (event: { target: unknown }) => void, capture: boolean): void;
      removeEventListener(type: "pointerdown", listener: (event: { target: unknown }) => void, capture: boolean): void;
    }
  | undefined;

type WebContextMenuEvent = {
  nativeEvent: { pageX: number; pageY: number };
  preventDefault(): void;
  stopPropagation(): void;
};

export type MenuPoint = { x: number; y: number };

export function contextMenuProps(handler: (point: MenuPoint) => void): object {
  if (Platform.OS !== "web") return {};
  return {
    onContextMenu: (event: WebContextMenuEvent) => {
      event.preventDefault();
      event.stopPropagation();
      handler({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
    },
  };
}

export function onEscapeKey(handler: () => void): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};
  const listener = (event: { key: string }) => {
    if (event.key === "Escape") handler();
  };
  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}

export function onPressOutside(inside: () => unknown, handler: () => void): () => void {
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};
  const listener = (event: { target: unknown }) => {
    const node = inside() as { contains?: (target: unknown) => boolean } | null;
    if (typeof node?.contains !== "function" || node.contains(event.target)) return;
    handler();
  };
  document.addEventListener("pointerdown", listener, true);
  return () => document.removeEventListener("pointerdown", listener, true);
}
