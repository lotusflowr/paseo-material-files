import type { IconPayload } from "../shared/files";
import { ICON_DATA, SVGS } from "./icons.generated";

const NAMES: Record<string, string> = ICON_DATA.names;
const EXTS: Record<string, string> = ICON_DATA.exts;
const FOLDERS: Record<string, string> = ICON_DATA.folders;
const FOLDERS_OPEN: Record<string, string> = ICON_DATA.foldersOpen;
const LIGHT: Record<string, string> = ICON_DATA.light;

export function fileIcon(name: string): string {
  const lower = name.toLowerCase();
  const byName = NAMES[lower];
  if (byName) return byName;
  for (let i = lower.indexOf("."); i !== -1; i = lower.indexOf(".", i + 1)) {
    const hit = EXTS[lower.slice(i + 1)];
    if (hit) return hit;
  }
  return ICON_DATA.file;
}

export function folderIcons(name: string): { icon: string; iconOpen: string } {
  const lower = name.toLowerCase();
  const closed = FOLDERS[lower];
  const open = FOLDERS_OPEN[lower];
  return {
    icon: closed ?? ICON_DATA.folder,
    iconOpen: open ?? (closed && SVGS[`${closed}-open`] ? `${closed}-open` : ICON_DATA.folderOpen),
  };
}

export function iconPayload(keys: Iterable<string | undefined>): IconPayload {
  const icons: Record<string, string> = {};
  const light: Record<string, string> = {};
  const add = (key: string) => {
    if (!(key in icons) && SVGS[key]) icons[key] = SVGS[key];
  };
  for (const key of keys) {
    if (!key) continue;
    add(key);
    const twin = LIGHT[key];
    if (twin && SVGS[twin]) {
      light[key] = twin;
      add(twin);
    }
  }
  return { icons, light };
}
