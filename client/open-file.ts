import type { PluginTabPlacement, PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { prefersFilesOnSide } from "./web";

/**
 * Opens a workspace file the way Paseo's own Files tree does (open-beside.ts,
 * `openPreferredWorkspacePreview`):
 *
 * 1. A file that is already open is focused where it is.
 * 2. Otherwise it opens in the focused main pane, or in the side pane when Open location →
 *    Explorer Files is "On the side". On phones "beside" means the main pane.
 * 3. If that pane was showing an unmodified file, the new file takes its place (a preview tab).
 *
 * Paseo swaps a preview tab in place; plugins can only open and close, so the new tab lands at the
 * end of the pane's tabs rather than at the old one's position.
 */
export function openFileLikePaseo(
  layout: PluginWorkspaceLayout,
  path: string,
  samePath: (a: string, b: string) => boolean,
): void {
  const before = layout.get();
  const existing = before.tabs.find(
    (t) => t.panelId === "paseo/file" && typeof t.params.path === "string" && samePath(t.params.path, path),
  );
  if (existing) {
    layout.focus(existing.id);
    return;
  }

  const placement: PluginTabPlacement | undefined = prefersFilesOnSide()
    ? { type: "beside" }
    : before.focusedPaneId
      ? { type: "pane", paneId: before.focusedPaneId }
      : undefined;
  const opened = layout.open({ panelId: "paseo/file", params: { path } }, { placement });

  const pane = before.panes.find((p) => p.id === opened.paneId);
  const previous = pane?.activeTabId ? before.tabs.find((t) => t.id === pane.activeTabId) : undefined;
  if (previous && previous.id !== opened.tabId && previous.panelId === "paseo/file" && !previous.modified) {
    layout.close(previous.id);
  }
}
