export type MenuItem = {
  id: string;
  label: string;
  icon: string;
  danger?: boolean;
  onPress: () => void;
};

export type MenuGroup = MenuItem[];

const WIDTH = 230;
export const ITEM_HEIGHT = 28;
export const COMPACT_ITEM_HEIGHT = 44;
export const SEPARATOR_HEIGHT = 9;
export const PADDING = 4;
const EDGE = 4;

export function menuHeight(groups: readonly MenuGroup[], itemHeight = ITEM_HEIGHT): number {
  const shown = groups.filter((g) => g.length > 0);
  const items = shown.reduce((n, g) => n + g.length, 0);
  return items * itemHeight + Math.max(0, shown.length - 1) * SEPARATOR_HEIGHT + PADDING * 2;
}

export function menuSize(
  groups: readonly MenuGroup[],
  bounds: { width: number; height: number },
): { width: number; height: number; scrolls: boolean } {
  const full = menuHeight(groups);
  const room = Math.max(0, bounds.height - EDGE * 2);
  return { width: Math.min(WIDTH, bounds.width - EDGE * 2), height: Math.min(full, room), scrolls: full > room };
}

export function placeMenu(
  point: { x: number; y: number },
  bounds: { width: number; height: number },
  size: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(point.x, bounds.width - size.width - EDGE));
  const top = point.y + size.height > bounds.height - EDGE ? Math.max(EDGE, bounds.height - size.height - EDGE) : point.y;
  return { left, top };
}
