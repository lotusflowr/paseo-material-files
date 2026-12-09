import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const localStorage: { getItem(key: string): string | null } | undefined;

/**
 * Paseo's Settings → Layout → Open location → "Explorer Files" choice: true for "On the side".
 *
 * Paseo gives plugins no API for this preference, so this reads the app's own settings record
 * (`@paseo:app-settings` → `openInSidePane.explorerFiles`, as of Paseo 0.20), falling back to the
 * pre-migration `@paseo:settings` record, as the better-paseo plugin does. It is not a public
 * contract: if the key or shape changes, this returns false and files open in the main panel.
 * Paseo only opens beside in split-pane layouts and ignores the preference on phones and tablets,
 * so native returns false without reading device storage.
 */
export function prefersFilesOnSide(): boolean {
  if (Platform.OS !== "web") return false;
  for (const key of ["@paseo:app-settings", "@paseo:settings"]) {
    try {
      const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
      if (!raw) continue;
      const settings = JSON.parse(raw) as { openInSidePane?: { explorerFiles?: unknown } };
      return settings.openInSidePane?.explorerFiles === true;
    } catch {
      // Unreadable record: try the next one.
    }
  }
  return false;
}
