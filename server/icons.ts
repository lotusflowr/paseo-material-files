import type { IconPayload } from "../shared/files";
import { ICON_DATA, SVGS } from "./icons.generated";

const NAMES: Record<string, string> = ICON_DATA.names;
const EXTS: Record<string, string> = ICON_DATA.exts;
const FOLDERS: Record<string, string> = ICON_DATA.folders;
const FOLDERS_OPEN: Record<string, string> = ICON_DATA.foldersOpen;
const LIGHT: Record<string, string> = ICON_DATA.light;

/** Material Icon Theme's icon for a file: by exact name, then by the longest matching extension. */
export function fileIcon(name: string): string {
  const lower = name.toLowerCase();
  const byName = NAMES[lower];
  if (byName) return byName;
  // "gpui-kit.d.ts" tries "kit.d.ts", then "d.ts", then "ts".
  for (let i = lower.indexOf("."); i !== -1; i = lower.indexOf(".", i + 1)) {
    const hit = EXTS[lower.slice(i + 1)];
    if (hit) return hit;
  }
  return ICON_DATA.file;
}

/** Material Icon Theme's closed and open icons for a folder name. */
export function folderIcons(name: string): { icon: string; iconOpen: string } {
  const lower = name.toLowerCase();
  const closed = FOLDERS[lower];
  const open = FOLDERS_OPEN[lower];
  return {
    icon: closed ?? ICON_DATA.folder,
    iconOpen: open ?? (closed && SVGS[`${closed}-open`] ? `${closed}-open` : ICON_DATA.folderOpen),
  };
}

/** The SVGs for `keys` and their light-theme twins, to send along with a listing. */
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
